import { useCallback, useEffect, useEffectEvent, useRef } from 'react'

// Keep the saved choice IDs so existing device preferences still work.
export const timerMelodies = {
  morning: { label: 'timerMelodyNordic', url: '/timer-sounds/nordic-morning-chime.mp3' },
  bells: { label: 'timerMelodyWoodland', url: '/timer-sounds/sunlit-woodland-timer.mp3' },
  bright: { label: 'timerMelodySeedShaker', url: '/timer-sounds/seed-shaker-motif.mp3' },
  'royal-palace': { label: 'timerMelodyRoyalPalace', url: '/timer-sounds/royal-palace-cadence.mp3' },
  'forrest-place': { label: 'timerMelodyForrestPlace', url: '/timer-sounds/forrest-place.mp3' },
  'jylland-chime': { label: 'timerMelodyJyllandChime', url: '/timer-sounds/jylland-chime.mp3' },
} as const

export type TimerMelody = keyof typeof timerMelodies
export const defaultTimerMelody: TimerMelody = 'morning'
const alarmPauseMs = 10000

export function isTimerMelody(value: string | null): value is TimerMelody {
  return value !== null && Object.hasOwn(timerMelodies, value)
}

export function useRecipeTimerAudio(melody: TimerMelody, ringing: boolean) {
  const audio = useRef<AudioContext | null>(null)
  const buffers = useRef(new Map<TimerMelody, Promise<AudioBuffer>>())
  const playing = useRef<AudioBufferSourceNode | null>(null)
  const previewRequest = useRef(0)
  const alarmChoice = useEffectEvent(() => melody)

  const silence = useCallback(() => {
    const source = playing.current
    if (!source) return
    playing.current = null
    source.onended = null
    source.stop()
    source.disconnect()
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

  const loadTrack = useCallback((context: AudioContext, choice: TimerMelody) => {
    const cache = buffers.current
    const cached = cache.get(choice)
    if (cached) return cached
    const pending = fetch(timerMelodies[choice].url).then(async (response) => {
      if (!response.ok) throw new Error('Cooking timer track could not be loaded')
      return context.decodeAudioData(await response.arrayBuffer())
    }).catch((error) => {
      if (cache.get(choice) === pending) cache.delete(choice)
      throw error
    })
    cache.set(choice, pending)
    return pending
  }, [])

  const play = useCallback((context: AudioContext, buffer: AudioBuffer, onEnded?: () => void) => {
    silence()
    const source = context.createBufferSource()
    source.buffer = buffer
    source.connect(context.destination)
    source.onended = () => {
      playing.current = null
      source.disconnect()
      onEnded?.()
    }
    try {
      source.start()
      playing.current = source
    } catch (error) {
      source.onended = null
      source.disconnect()
      throw error
    }
  }, [silence])

  const prepareAlarm = useCallback(async () => {
    const context = await unlockAudio()
    if (context && audio.current === context) await loadTrack(context, melody).catch(() => {})
  }, [loadTrack, melody, unlockAudio])

  const previewMelody = useCallback(async () => {
    if (ringing) return
    const request = ++previewRequest.current
    const context = await unlockAudio()
    if (!context) return
    try {
      const buffer = await loadTrack(context, melody)
      if (request === previewRequest.current && audio.current === context) play(context, buffer)
    } catch {
      // The timer still works visually if a sound is unavailable.
    }
  }, [loadTrack, melody, play, ringing, unlockAudio])

  useEffect(() => {
    const cache = buffers.current
    return () => {
      silence()
      if (audio.current) void audio.current.close().catch(() => {})
      audio.current = null
      cache.clear()
    }
  }, [silence])

  useEffect(() => {
    if (!ringing) return
    previewRequest.current++
    silence()
    let active = true
    let pause: number | undefined

    function scheduleReplay() {
      if (active) pause = window.setTimeout(() => void ring(), alarmPauseMs)
    }

    async function ring() {
      const context = await unlockAudio()
      if (!active || !context) return
      try {
        const buffer = await loadTrack(context, alarmChoice())
        if (active) play(context, buffer, scheduleReplay)
      } catch {
        scheduleReplay()
      }
    }

    void ring()
    return () => {
      active = false
      window.clearTimeout(pause)
      silence()
    }
  }, [loadTrack, play, ringing, silence, unlockAudio])

  return { prepareAlarm, previewMelody }
}
