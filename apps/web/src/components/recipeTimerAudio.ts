import { useCallback, useEffect, useRef } from 'react'

// Pitches are MIDI note numbers. Each beat lasts 0.23 seconds.
export const timerMelodies = {
  morning: { label: 'timerMelodyMorning', wave: 'sine', notes: [[72, 1], [76, 1], [79, 1], [81, 1], [79, 1], [76, 1], [84, 2]] },
  bells: { label: 'timerMelodyBells', wave: 'sine', notes: [[79, 2], [76, 1], [81, 2], [77, 1], [76, 1], [72, 2]] },
  bright: { label: 'timerMelodyBright', wave: 'triangle', notes: [[72, 1], [74, 1], [76, 2], [79, 1], [81, 1], [83, 1], [84, 2]] },
} as const

export type TimerMelody = keyof typeof timerMelodies
export const defaultTimerMelody: TimerMelody = 'morning'
export const alarmRepeatMs = 5000

export function isTimerMelody(value: string | null): value is TimerMelody {
  return value !== null && Object.hasOwn(timerMelodies, value)
}

function playMelody(audio: AudioContext, choice: TimerMelody) {
  const { wave, notes } = timerMelodies[choice]
  const phrase = audio.createGain()
  const beatLength = 0.23
  let onset = audio.currentTime + 0.025
  let playing = true
  const stop = () => {
    if (!playing) return
    playing = false
    phrase.disconnect()
  }
  phrase.connect(audio.destination)
  for (const [index, [pitch, beats]] of notes.entries()) {
    const end = onset + beats * beatLength
    const note = audio.createOscillator()
    const volume = audio.createGain()
    note.type = wave
    note.frequency.value = 440 * 2 ** ((pitch - 69) / 12)
    volume.gain.setValueAtTime(0, onset)
    volume.gain.linearRampToValueAtTime(0.22, onset + 0.018)
    volume.gain.exponentialRampToValueAtTime(0.001, end)
    note.connect(volume)
    volume.connect(phrase)
    note.onended = () => {
      note.disconnect()
      volume.disconnect()
      if (index === notes.length - 1) stop()
    }
    note.start(onset)
    note.stop(end)
    onset = end
  }
  return stop
}

export function useRecipeTimerAudio(melody: TimerMelody, ringing: boolean) {
  const audio = useRef<AudioContext | null>(null)
  const stopPhrase = useRef<(() => void) | null>(null)

  const silence = useCallback(() => {
    stopPhrase.current?.()
    stopPhrase.current = null
  }, [])

  const unlockAudio = useCallback(async () => {
    try {
      if (typeof AudioContext !== 'function') return null
      const context = audio.current ??= new AudioContext()
      if (context.state !== 'running') await context.resume()
      return context.state === 'running' ? context : null
    } catch {
      return null
    }
  }, [])

  const play = useCallback((context: AudioContext, choice: TimerMelody) => {
    silence()
    stopPhrase.current = playMelody(context, choice)
  }, [silence])

  const previewMelody = useCallback(async () => {
    const context = await unlockAudio()
    if (context?.state === 'running') play(context, melody)
  }, [melody, play, unlockAudio])

  useEffect(() => () => {
    silence()
    if (audio.current) void audio.current.close().catch(() => {})
    audio.current = null
  }, [silence])

  useEffect(() => {
    if (!ringing) return
    let active = true
    let waiting = false
    function repeat() {
      const context = audio.current
      if (!context) return
      if (context.state === 'running') {
        play(context, melody)
      } else if (!waiting) {
        waiting = true
        void unlockAudio().then((ready) => {
          waiting = false
          if (active && ready) play(ready, melody)
        })
      }
    }
    repeat()
    const interval = window.setInterval(repeat, alarmRepeatMs)
    return () => {
      active = false
      window.clearInterval(interval)
      silence()
    }
  }, [melody, play, ringing, silence, unlockAudio])

  return { unlockAudio, previewMelody }
}
