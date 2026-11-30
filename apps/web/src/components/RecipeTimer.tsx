import { createContext, Fragment, useCallback, useContext, useEffect, useRef, useState, type ReactNode } from 'react'
import { useAuth } from '../auth/AuthContext'
import { translator } from '../i18n'
import { findRecipeDurations, formatRecipeCountdown } from '../utils/recipeDurations'
import { AppIcon } from './AppIcon'
import './RecipeTimer.css'

const StartRecipeTimer = createContext<((seconds: number) => void) | null>(null)
const chimeNotes = [523.25, 659.25, 783.99, 1046.5]
type Countdown = { endsAt: number }

function playTimerChime(audio: AudioContext) {
  const start = audio.currentTime + 0.03
  chimeNotes.forEach((frequency, index) => {
    const onset = start + index * 0.19
    const note = audio.createOscillator()
    const volume = audio.createGain()
    note.type = 'sine'
    note.frequency.value = frequency
    volume.gain.setValueAtTime(0, onset)
    volume.gain.linearRampToValueAtTime(0.22, onset + 0.025)
    volume.gain.exponentialRampToValueAtTime(0.001, onset + 0.38)
    note.connect(volume)
    volume.connect(audio.destination)
    note.start(onset)
    note.stop(onset + 0.4)
    note.onended = () => {
      note.disconnect()
      volume.disconnect()
    }
  })
}

export function RecipeTimerProvider({ children }: { children: ReactNode }) {
  const { account } = useAuth()
  const t = translator(account?.locale)
  const audio = useRef<AudioContext | null>(null)
  const active = useRef<Countdown | null>(null)
  const [timer, setTimer] = useState<Countdown | null>(null)
  const [remaining, setRemaining] = useState(0)

  const startTimer = useCallback((seconds: number) => {
    try {
      if (typeof AudioContext === 'function') {
        const context = audio.current ??= new AudioContext()
        if (context.state !== 'running') void context.resume().catch(() => {})
      }
    } catch {
      // The visible timer also works when audio is unavailable.
    }
    const next = { endsAt: Date.now() + seconds * 1000 }
    active.current = next
    setRemaining(seconds)
    setTimer(next)
  }, [])

  useEffect(() => () => {
    if (audio.current) void audio.current.close().catch(() => {})
  }, [])

  useEffect(() => {
    if (!timer) return

    const tick = () => {
      if (active.current !== timer) return
      const seconds = Math.max(0, Math.ceil((timer.endsAt - Date.now()) / 1000))
      setRemaining(seconds)
      if (seconds > 0) return

      stop()
      const context = audio.current
      if (context?.state === 'running') playTimerChime(context)
      else if (context) {
        void context.resume().then(() => {
          if (active.current === timer && context.state === 'running') playTimerChime(context)
        }).catch(() => {})
      }
    }

    const interval = window.setInterval(tick, 200)
    document.addEventListener('visibilitychange', tick)
    window.addEventListener('pageshow', tick)
    function stop() {
      window.clearInterval(interval)
      document.removeEventListener('visibilitychange', tick)
      window.removeEventListener('pageshow', tick)
    }
    return stop
  }, [timer])

  const finished = timer !== null && remaining === 0
  return (
    <StartRecipeTimer.Provider value={startTimer}>
      {children}
      <span className="recipe-timer-status" role="status">{finished ? t('cookingTimerFinished') : ''}</span>
      {timer && (
        <aside className="recipe-timer" data-finished={finished} aria-label={t('cookingTimer')}>
          <AppIcon name="timer" />
          <div className="recipe-timer__readout">
            <span className="recipe-timer__label">{finished ? t('cookingTimerFinished') : t('cookingTimer')}</span>
            <span className="recipe-timer__digits" role="timer">{formatRecipeCountdown(remaining)}</span>
          </div>
          <button
            className="recipe-timer__close"
            type="button"
            aria-label={finished ? t('dismissCookingTimer') : t('cancelCookingTimer')}
            onClick={() => { active.current = null; setTimer(null) }}
          >
            <AppIcon name="close" />
          </button>
        </aside>
      )}
    </StartRecipeTimer.Provider>
  )
}

export function RecipeInstructionText({ text }: { text: string }) {
  const startTimer = useContext(StartRecipeTimer)
  const { account } = useAuth()
  const t = translator(account?.locale)
  if (!startTimer) return text

  const durations = findRecipeDurations(text)
  const endOf = (index: number) => {
    const previous = durations[index]
    return previous ? previous.start + previous.text.length : 0
  }
  const fragments = durations.map((duration, index) => {
    const label = `${duration.text} · ${t('startCookingTimer')} (${formatRecipeCountdown(duration.seconds)})`

    return (
      <Fragment key={duration.start}>
        {text.slice(endOf(index - 1), duration.start)}
        <button
          className="instruction-duration"
          type="button"
          aria-label={label}
          onClick={() => startTimer(duration.seconds)}
        >
          {duration.text}
        </button>
      </Fragment>
    )
  })
  return <>{fragments}{text.slice(endOf(durations.length - 1))}</>
}
