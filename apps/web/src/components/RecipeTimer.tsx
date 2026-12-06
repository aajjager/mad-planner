import { createContext, Fragment, useCallback, useContext, useEffect, useEffectEvent, useId, useMemo, useRef, useState, type ReactNode } from 'react'
import { useAuth } from '../auth/AuthContext'
import { translator } from '../i18n'
import { cancelRecipeTimerAlert, scheduleRecipeTimerAlert } from '../push'
import { findRecipeDurations, formatRecipeCountdown, maxRecipeTimerSeconds, parseRecipeCountdown } from '../utils/recipeDurations'
import { AppIcon } from './AppIcon'
import { defaultTimerMelody, isTimerMelody, timerMelodies, useRecipeTimerAudio, type TimerMelody } from './recipeTimerAudio'
import './RecipeTimer.css'

type Step = { recipe: string; step: number; recipeId?: number }
type Countdown = Step & { id: number; endsAt: number }
type TimerEdit = { id: number; value: string; invalid: boolean }
const StartRecipeTimer = createContext<((seconds: number, step: Step) => void) | null>(null)
const TimerSoundSettings = createContext<{
  melody: TimerMelody
  setMelody: (melody: TimerMelody) => void
  previewMelody: () => Promise<void>
  canPreview: boolean
} | null>(null)

export function RecipeTimerProvider({ children }: { children: ReactNode }) {
  const { account } = useAuth()
  const t = translator(account?.locale)
  const key = `madplanner:timer-melody:${account?.family_id}:${account?.id}`
  const [melody, setSelectedMelody] = useState(() => {
    try {
      const saved = localStorage.getItem(key)
      if (isTimerMelody(saved)) return saved
    } catch {
      // The default melody is available even when browser storage is disabled.
    }
    return defaultTimerMelody
  })
  const [timers, setTimers] = useState<Countdown[]>([])
  const [now, setNow] = useState(Date.now)
  const [edit, setEdit] = useState<TimerEdit | null>(null)
  const editorId = useId()
  const editTrigger = useRef<HTMLButtonElement>(null)
  const nextTimerId = useRef(0)
  const pendingAlerts = useRef(new Map<number, Promise<string | null>>())
  const finishedTimers = timers.filter(({ endsAt }) => endsAt <= now)
  const finishedTimerIds = finishedTimers.map(({ id }) => id).join(',')
  const hasCountdown = timers.length > finishedTimers.length
  const ringing = finishedTimers.length > 0
  const { prepareAlarm, previewMelody } = useRecipeTimerAudio(melody, ringing)

  const cancelBackgroundAlert = useCallback((timerId: number) => {
    const scheduled = pendingAlerts.current.get(timerId)
    if (!scheduled) return
    pendingAlerts.current.delete(timerId)
    void scheduled.then((id) => id ? cancelRecipeTimerAlert(id) : undefined).catch(() => {})
  }, [])

  const syncBackgroundAlert = useCallback(({ id, recipeId, step, endsAt }: Countdown) => {
    if (!recipeId || !account?.browser_notifications_enabled) {
      cancelBackgroundAlert(id)
      return
    }
    const previous = pendingAlerts.current.get(id)
    const schedule = (alertId: string | null) => {
      const seconds = Math.ceil((endsAt - Date.now()) / 1000)
      if (seconds <= 0) return alertId
      return (alertId
        ? scheduleRecipeTimerAlert(seconds, recipeId, step, alertId)
        : scheduleRecipeTimerAlert(seconds, recipeId, step)
      ).then((updatedId) => updatedId ?? alertId).catch(() => alertId)
    }
    // Keep requests in order and skip edits superseded by another action.
    const next: Promise<string | null> = previous
      ? previous.then((alertId) => pendingAlerts.current.get(id) === next ? schedule(alertId) : alertId)
      : Promise.resolve(schedule(null))
    pendingAlerts.current.set(id, next)
  }, [account?.browser_notifications_enabled, cancelBackgroundAlert])

  const startTimer = useCallback((seconds: number, step: Step) => {
    void prepareAlarm()
    const startedAt = Date.now()
    const next = { ...step, id: ++nextTimerId.current, endsAt: startedAt + seconds * 1000 }
    setNow(startedAt)
    setTimers((current) => [...current, next])
    syncBackgroundAlert(next)
  }, [prepareAlarm, syncBackgroundAlert])

  function updateTimer(timer: Countdown, endsAt: number, changedAt: number) {
    const next = { ...timer, endsAt }
    if (timer.endsAt <= changedAt) void prepareAlarm()
    setNow(changedAt)
    setTimers((current) => current.map((item) => item.id === timer.id ? next : item))
    syncBackgroundAlert(next)
  }

  function extendTimer(timer: Countdown) {
    const changedAt = Date.now()
    const endsAt = Math.min(Math.max(timer.endsAt, changedAt) + 60_000, changedAt + maxRecipeTimerSeconds * 1000)
    updateTimer(timer, endsAt, changedAt)
  }

  function closeEditor() {
    editTrigger.current?.focus()
    setEdit(null)
  }

  const acknowledgeFinishedTimers = useEffectEvent(() => {
    if (document.hidden) return
    for (const timer of finishedTimers) cancelBackgroundAlert(timer.id)
  })

  useEffect(() => {
    acknowledgeFinishedTimers()
  }, [finishedTimerIds])

  useEffect(() => {
    const handleVisibility = () => acknowledgeFinishedTimers()
    document.addEventListener('visibilitychange', handleVisibility)
    return () => document.removeEventListener('visibilitychange', handleVisibility)
  }, [])

  const setMelody = useCallback((choice: TimerMelody) => {
    setSelectedMelody(choice)
    try {
      localStorage.setItem(key, choice)
    } catch {
      // The current session can still use the chosen melody.
    }
  }, [key])
  const soundSettings = useMemo(() => ({ melody, setMelody, previewMelody, canPreview: !ringing }), [melody, setMelody, previewMelody, ringing])

  useEffect(() => {
    if (!hasCountdown) return
    const tick = () => setNow(Date.now())
    const interval = window.setInterval(tick, 200)
    document.addEventListener('visibilitychange', tick)
    window.addEventListener('pageshow', tick)
    return () => {
      window.clearInterval(interval)
      document.removeEventListener('visibilitychange', tick)
      window.removeEventListener('pageshow', tick)
    }
  }, [hasCountdown])

  const stepLabel = (timer: Step) => `${t('cookingTimerStep')} ${timer.step}`
  const timerLabel = (timer: Step) => `${stepLabel(timer)} · ${timer.recipe}`

  return (
    <StartRecipeTimer.Provider value={startTimer}>
      <TimerSoundSettings.Provider value={soundSettings}>
        {children}
      </TimerSoundSettings.Provider>
      <span className="recipe-timer-status" role="status">
        {finishedTimers.length > 0 && `${t('cookingTimerFinished')} · ${finishedTimers.map(timerLabel).join(', ')}`}
      </span>
      {timers.length > 0 && (
        <aside className="recipe-timer" aria-label={t('cookingTimers')}>
          <ul className="recipe-timer__list">
            {timers.map((timer) => {
              const seconds = Math.max(0, Math.ceil((timer.endsAt - now) / 1000))
              const finished = seconds === 0
              const activeEdit = edit?.id === timer.id ? edit : null
              const formId = `${editorId}-${timer.id}`
              return (
                <li key={timer.id} className="recipe-timer__row" data-finished={finished}>
                  <div className="recipe-timer__readout">
                    <span className="recipe-timer__label" title={timerLabel(timer)}>{timerLabel(timer)}</span>
                    <span className="recipe-timer__digits" role="timer" aria-label={timerLabel(timer)}>
                      {finished ? t('cookingTimerFinished') : formatRecipeCountdown(seconds)}
                    </span>
                  </div>
                  <button
                    className="recipe-timer__close"
                    type="button"
                    aria-label={`${t(finished ? 'dismissCookingTimer' : 'cancelCookingTimer')} · ${timerLabel(timer)}`}
                    onClick={() => {
                      cancelBackgroundAlert(timer.id)
                      if (activeEdit) setEdit(null)
                      setTimers((current) => current.filter(({ id }) => id !== timer.id))
                    }}
                  >
                    <AppIcon name="close" />
                  </button>
                  <div className="recipe-timer__actions">
                    <button className="recipe-timer__action" type="button"
                      aria-label={`${t('editCookingTimer')} · ${timerLabel(timer)}`}
                      aria-expanded={!!activeEdit} aria-controls={activeEdit ? formId : undefined}
                      onClick={(event) => {
                        if (activeEdit) { closeEditor(); return }
                        editTrigger.current = event.currentTarget
                        const remaining = Math.max(1, Math.ceil((timer.endsAt - Date.now()) / 1000))
                        setEdit({ id: timer.id, value: formatRecipeCountdown(remaining), invalid: false })
                      }}>
                      {t('editCookingTimer')}
                    </button>
                    <button className="recipe-timer__action recipe-timer__action--primary" type="button"
                      disabled={!!activeEdit || seconds >= maxRecipeTimerSeconds}
                      aria-label={`${t('extendCookingTimer')} · ${timerLabel(timer)}`}
                      onClick={() => extendTimer(timer)}>
                      {t('extendCookingTimer')}
                    </button>
                  </div>
                  {activeEdit && <form id={formId} className="recipe-timer__editor"
                    onSubmit={(event) => {
                      event.preventDefault()
                      const remaining = parseRecipeCountdown(activeEdit.value)
                      if (!remaining) {
                        setEdit({ ...activeEdit, invalid: true })
                        return
                      }
                      const changedAt = Date.now()
                      updateTimer(timer, changedAt + remaining * 1000, changedAt)
                      closeEditor()
                    }}
                    onKeyDown={(event) => { if (event.key === 'Escape') { event.preventDefault(); closeEditor() } }}>
                    <label className="field">
                      <span>{t('cookingTimerRemaining')}</span>
                      <input type="text" value={activeEdit.value} autoComplete="off" spellCheck={false}
                        aria-invalid={activeEdit.invalid}
                        onChange={(event) => setEdit({ id: timer.id, value: event.target.value, invalid: false })} />
                    </label>
                    {activeEdit.invalid && <small role="alert">{t('cookingTimerInvalid')}</small>}
                    <div className="recipe-timer__actions">
                      <button className="recipe-timer__action" type="button" onClick={closeEditor}>{t('cancel')}</button>
                      <button className="recipe-timer__action recipe-timer__action--primary" type="submit">{t('saveCookingTimer')}</button>
                    </div>
                  </form>}
                </li>
              )
            })}
          </ul>
        </aside>
      )}
    </StartRecipeTimer.Provider>
  )
}

export function RecipeTimerMelodySetting() {
  const sound = useContext(TimerSoundSettings)
  const { account } = useAuth()
  const t = translator(account?.locale)
  const helpId = useId()
  if (!sound) return null

  return (
    <div className="recipe-timer-setting">
      <label className="field">
        <span>{t('timerMelody')}</span>
        <select value={sound.melody} aria-describedby={helpId} onChange={(event) => {
          if (isTimerMelody(event.target.value)) sound.setMelody(event.target.value)
        }}>
          {Object.entries(timerMelodies).map(([id, { label }]) => <option key={id} value={id}>{t(label)}</option>)}
        </select>
      </label>
      <button className="button" type="button" disabled={!sound.canPreview} onClick={() => void sound.previewMelody()}>{t('previewTimerMelody')}</button>
      <small id={helpId}>{t('timerMelodyDevice')}</small>
      <small>{t('timerBackgroundAlert')}</small>
    </div>
  )
}

export function RecipeInstructionText({ text, recipe, step, recipeId }: Step & { text: string }) {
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
          onClick={() => startTimer(duration.seconds, { recipe, step, recipeId })}
        >
          {duration.text}
        </button>
      </Fragment>
    )
  })
  return <>{fragments}{text.slice(endOf(durations.length - 1))}</>
}
