import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import type { GuideCue } from '../../data/motoMendezSpaces'

/**
 * Guía virtual con narración:
 *  - Reproduce el .mp3 de la sala si existe.
 *  - Si no existe (o falla), usa Web Speech API en español, frase por frase.
 *  - Mantiene un reloj único que sincroniza subtítulos y barra de progreso.
 */

export type NarrationSource = 'detecting' | 'audio' | 'tts' | 'none'

interface Guide {
  audio: string
  cues: GuideCue[]
}

const CHARS_PER_SEC = 14.5
const CUE_GAP = 0.45

const hasTTS = () => typeof window !== 'undefined' && 'speechSynthesis' in window
const audioExistsCache = new Map<string, Promise<boolean>>()

function audioExists(url: string): Promise<boolean> {
  let p = audioExistsCache.get(url)
  if (!p) {
    p = fetch(url, { method: 'HEAD', cache: 'no-cache' })
      .then((res) => res.ok && !(res.headers.get('content-type') ?? '').includes('text/html'))
      .catch(() => false)
    audioExistsCache.set(url, p)
  }
  return p
}

let cachedVoice: SpeechSynthesisVoice | null | undefined
function spanishVoice(): SpeechSynthesisVoice | null {
  if (!hasTTS()) return null
  if (cachedVoice) return cachedVoice
  const voices = window.speechSynthesis.getVoices()
  if (!voices.length) return null
  const pref = ['es-BO', 'es-AR', 'es-419', 'es-MX', 'es-US', 'es-ES']
  cachedVoice =
    pref.map((l) => voices.find((v) => v.lang.replace('_', '-') === l)).find(Boolean) ??
    voices.find((v) => v.lang.toLowerCase().startsWith('es')) ??
    null
  return cachedVoice
}

/** Desbloquea audio y voz en iOS/Android: llamar dentro de un gesto del usuario. */
export function unlockNarration() {
  if (hasTTS()) {
    const u = new SpeechSynthesisUtterance(' ')
    u.volume = 0
    window.speechSynthesis.speak(u)
    spanishVoice()
  }
}

export function useGuideNarration(guide: Guide, opts: { autoplay: boolean }) {
  const [source, setSource] = useState<NarrationSource>('detecting')
  const [playing, setPlaying] = useState(false)
  const [muted, setMutedState] = useState(false)
  const [time, setTime] = useState(0)
  const [duration, setDuration] = useState(0)

  // Tiempos estimados de cada subtítulo (se reescalan a la duración real del mp3).
  const baseTimeline = useMemo(() => {
    let t = 0
    return guide.cues.map((c) => {
      const len = c.text.length / CHARS_PER_SEC + CUE_GAP
      const start = c.start ?? t
      t = start + len
      return { start, end: t }
    })
  }, [guide])
  const baseTotal = baseTimeline.length ? baseTimeline[baseTimeline.length - 1].end : 0

  const timeline = useMemo(() => {
    if (source !== 'audio' || !duration || guide.cues.some((c) => c.start !== undefined)) return baseTimeline
    const k = duration / baseTotal
    return baseTimeline.map((c) => ({ start: c.start * k, end: c.end * k }))
  }, [source, duration, baseTimeline, baseTotal, guide])

  const total = source === 'audio' && duration ? duration : baseTotal

  const r = useRef({
    audio: null as HTMLAudioElement | null,
    t: 0,
    playing: false,
    muted: false,
    speakingCue: -1,
    speaking: false,
    speakStarted: 0,
    ttsToken: 0,
    raf: 0,
    last: 0,
    lastUi: 0,
    source: 'detecting' as NarrationSource,
    timeline: baseTimeline,
    total: baseTotal,
    wantPlay: false,
  })
  r.current.timeline = timeline
  r.current.total = total
  r.current.source = source
  r.current.muted = muted

  const cueAt = useCallback((t: number) => {
    const tl = r.current.timeline
    for (let i = tl.length - 1; i >= 0; i--) if (t >= tl[i].start) return i
    return 0
  }, [])

  const cancelSpeech = useCallback(() => {
    const s = r.current
    s.ttsToken++
    s.speaking = false
    s.speakingCue = -1
    if (hasTTS()) window.speechSynthesis.cancel()
  }, [])

  const speakCue = useCallback(
    (i: number) => {
      const s = r.current
      if (!hasTTS()) return
      cancelSpeech()
      const token = s.ttsToken
      const u = new SpeechSynthesisUtterance(guide.cues[i].text)
      const voice = spanishVoice()
      if (voice) u.voice = voice
      u.lang = voice?.lang ?? 'es-ES'
      u.rate = 1
      u.pitch = 1
      const done = () => {
        if (token !== s.ttsToken) return
        s.speaking = false
        const entry = s.timeline[i]
        if (entry) s.t = Math.max(s.t, entry.end)
      }
      u.onend = done
      u.onerror = done
      s.speaking = true
      s.speakingCue = i
      s.speakStarted = performance.now()
      window.speechSynthesis.speak(u)
    },
    [guide, cancelSpeech],
  )

  const stopLoop = useCallback(() => {
    cancelAnimationFrame(r.current.raf)
    r.current.raf = 0
  }, [])

  const loop = useCallback(() => {
    const s = r.current
    const now = performance.now()
    const dt = Math.min(0.25, (now - s.last) / 1000)
    s.last = now

    if (s.source === 'audio' && s.audio) {
      s.t = s.audio.currentTime
      if (s.audio.ended) s.t = s.total
    } else if (s.source === 'tts') {
      const i = cueAt(s.t)
      if (!s.muted && hasTTS()) {
        const cue = s.timeline[i]
        if (cue && !s.speaking && s.speakingCue !== i) speakCue(i)
        if (s.speaking && cue) {
          s.t = Math.min(s.t + dt, cue.end - 0.05)
          // Seguridad: algunos navegadores no disparan onend.
          const est = (cue.end - cue.start) * 2.5 + 3
          if ((now - s.speakStarted) / 1000 > est) {
            s.speaking = false
            s.t = cue.end
          }
        } else {
          s.t += dt
        }
      } else {
        s.t += dt
      }
    }

    if (s.t >= s.total - 0.01) {
      s.t = s.total
      s.playing = false
      cancelSpeech()
      setPlaying(false)
      setTime(s.t)
      stopLoop()
      return
    }
    if (now - s.lastUi > 90) {
      s.lastUi = now
      setTime(s.t)
    }
    s.raf = requestAnimationFrame(loop)
  }, [cueAt, speakCue, cancelSpeech, stopLoop])

  const startLoop = useCallback(() => {
    stopLoop()
    r.current.last = performance.now()
    r.current.raf = requestAnimationFrame(loop)
  }, [loop, stopLoop])

  const play = useCallback(() => {
    const s = r.current
    if (s.source === 'detecting') {
      s.wantPlay = true
      return
    }
    if (s.source === 'none') return
    if (s.t >= s.total - 0.05) s.t = 0
    s.playing = true
    setPlaying(true)
    if (s.source === 'audio' && s.audio) {
      s.audio.currentTime = s.t
      s.audio.play().catch(() => {
        s.playing = false
        setPlaying(false)
      })
    } else if (s.source === 'tts') {
      // Reanuda desde el inicio de la frase en curso.
      s.t = s.timeline[cueAt(s.t)]?.start ?? 0
      s.speakingCue = -1
    }
    startLoop()
  }, [cueAt, startLoop])

  const pause = useCallback(() => {
    const s = r.current
    s.wantPlay = false
    s.playing = false
    setPlaying(false)
    s.audio?.pause()
    cancelSpeech()
    stopLoop()
    setTime(s.t)
  }, [cancelSpeech, stopLoop])

  const toggle = useCallback(() => (r.current.playing ? pause() : play()), [play, pause])

  const setMuted = useCallback(
    (m: boolean) => {
      const s = r.current
      s.muted = m
      setMutedState(m)
      if (s.audio) s.audio.muted = m
      if (s.source === 'tts') {
        if (m) cancelSpeech()
        else if (s.playing) {
          s.t = s.timeline[cueAt(s.t)]?.start ?? s.t
          s.speakingCue = -1
        }
      }
    },
    [cancelSpeech, cueAt],
  )

  const seek = useCallback(
    (ratio: number) => {
      const s = r.current
      s.t = Math.max(0, Math.min(1, ratio)) * s.total
      if (s.source === 'audio' && s.audio) s.audio.currentTime = s.t
      if (s.source === 'tts') {
        cancelSpeech()
        s.t = s.timeline[cueAt(s.t)]?.start ?? s.t
      }
      setTime(s.t)
    },
    [cancelSpeech, cueAt],
  )

  // Detección de la fuente al cambiar de sala.
  useEffect(() => {
    const s = r.current
    s.t = 0
    s.playing = false
    s.speakingCue = -1
    setTime(0)
    setPlaying(false)
    setDuration(0)
    setSource('detecting')
    s.source = 'detecting'
    s.wantPlay = opts.autoplay
    cancelSpeech()
    stopLoop()

    let cancelled = false
    let audio: HTMLAudioElement | null = null
    let timeout = 0
    const fallback = () => {
      if (cancelled) return
      const src: NarrationSource = hasTTS() ? 'tts' : 'none'
      s.audio = null
      s.source = src
      setSource(src)
      if (s.wantPlay) queueMicrotask(() => play())
    }

    if (!guide.audio) {
      fallback()
    } else void audioExists(guide.audio).then((exists) => {
      if (cancelled) return
      if (!exists) return fallback()
      audio = new Audio()
      audio.preload = 'metadata'
      audio.muted = s.muted
      audio.addEventListener('loadedmetadata', () => {
        if (cancelled || !audio) return
        if (!isFinite(audio.duration) || audio.duration <= 0) return fallback()
        s.audio = audio
        s.source = 'audio'
        setDuration(audio.duration)
        setSource('audio')
        if (s.wantPlay) queueMicrotask(() => play())
      })
      audio.addEventListener('error', fallback)
      audio.src = guide.audio
      timeout = window.setTimeout(() => {
        if (r.current.source === 'detecting') fallback()
      }, 3500)
    })

    return () => {
      cancelled = true
      window.clearTimeout(timeout)
      if (audio) {
        audio.pause()
        audio.removeAttribute('src')
        audio.load()
        if (s.audio === audio) s.audio = null
      }
      cancelSpeech()
      stopLoop()
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [guide])

  // Las voces del sistema pueden cargarse tarde.
  useEffect(() => {
    if (!hasTTS()) return
    const onVoices = () => {
      cachedVoice = undefined
      spanishVoice()
    }
    window.speechSynthesis.addEventListener?.('voiceschanged', onVoices)
    return () => window.speechSynthesis.removeEventListener?.('voiceschanged', onVoices)
  }, [])

  const cueIndex = cueAt(time)
  return {
    source,
    playing,
    muted,
    time,
    total,
    progress: total ? time / total : 0,
    cueIndex,
    cueText: guide.cues[cueIndex]?.text ?? '',
    play,
    pause,
    toggle,
    seek,
    setMuted,
  }
}

export function formatTime(sec: number) {
  const s = Math.max(0, Math.round(sec))
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`
}
