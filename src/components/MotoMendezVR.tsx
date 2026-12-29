import {
  forwardRef,
  useCallback,
  useEffect,
  useImperativeHandle,
  useMemo,
  useRef,
  useState,
  type CSSProperties,
  type PointerEvent as RPointerEvent,
} from 'react'
import {
  INITIAL_SPACE,
  MAP_LINKS,
  MOTO_MENDEZ_SPACES,
  SPACES_BY_ID,
  type InfoHotspot,
  type MotoMendezSpace,
  type SpaceId,
} from '../data/motoMendezSpaces'
import type { MotoMendezEngine as Engine, RenderMode } from './moto-mendez/engine'
import { Icon } from './moto-mendez/icons'
import { formatTime, unlockNarration, useGuideNarration } from './moto-mendez/useGuideNarration'
import GuideChat from './GuideChat'

interface GuidePlayerHandle {
  play: () => void
}

/** Temporal: stick virtual deshabilitado en todo el recorrido; poner `true` para reactivarlo. */
const JOYSTICK_ENABLED = false

/**
 * Casa del Moto Méndez · Recorrido 3D / Realidad Virtual
 * Huella Chapaca — «San Lorenzo te conquista»
 */
export default function MotoMendezVR() {
  const containerRef = useRef<HTMLDivElement>(null)
  const labelsRef = useRef<HTMLDivElement>(null)
  const bottomControlsRef = useRef<HTMLDivElement>(null)
  const engineRef = useRef<Engine | null>(null)
  const guideRef = useRef<GuidePlayerHandle | null>(null)

  const [engineReady, setEngineReady] = useState(false)
  const [engineError, setEngineError] = useState<string | null>(null)
  const [started, setStarted] = useState(false)
  const [spaceId, setSpaceId] = useState<SpaceId>(INITIAL_SPACE)
  const [past, setPast] = useState(false)
  const [loading, setLoading] = useState(true)
  const [showLoading, setShowLoading] = useState(false)
  const [renderMode, setRenderMode] = useState<RenderMode>('panorama')
  const [hotspot, setHotspot] = useState<InfoHotspot | null>(null)
  const [mapOpen, setMapOpen] = useState(false)
  const [chatOpen, setChatOpen] = useState(false)
  const [gyroOn, setGyroOn] = useState(false)
  const [gyroBusy, setGyroBusy] = useState(false)
  const [xrSupported, setXrSupported] = useState(false)
  const [immersive, setImmersive] = useState<'none' | 'xr' | 'cardboard'>('none')
  const [toast, setToast] = useState<string | null>(null)
  const [showHints, setShowHints] = useState(true)
  const [bottomControlsHeight, setBottomControlsHeight] = useState(0)

  const space = SPACES_BY_ID[spaceId]
  const pastRef = useRef(past)
  pastRef.current = past
  const toastTimerRef = useRef<number | undefined>(undefined)

  const notify = useCallback((msg: string) => {
    setToast(msg)
    window.clearTimeout(toastTimerRef.current)
    toastTimerRef.current = window.setTimeout(() => setToast(null), 3800)
  }, [])

  useEffect(() => () => window.clearTimeout(toastTimerRef.current), [])

  const navigate = useCallback((target: SpaceId) => {
    setHotspot(null)
    setMapOpen(false)
    setSpaceId(target)
  }, [])

  // Callbacks siempre actualizados para el motor.
  const handlers = useRef({ navigate, setHotspot, setRenderMode, setImmersive })
  handlers.current = { navigate, setHotspot, setRenderMode, setImmersive }

  /* ------------------------------ Motor 3D ------------------------------ */
  useEffect(() => {
    if (!containerRef.current || !labelsRef.current) return
    let cancelled = false
    let engine: Engine | null = null
    setEngineError(null)
    void import('./moto-mendez/engine')
      .then(({ MotoMendezEngine }) => {
        if (cancelled || !containerRef.current || !labelsRef.current) return
        const instance = new MotoMendezEngine(containerRef.current, labelsRef.current, {
          onNavigate: (t) => handlers.current.navigate(t),
          onHotspot: (h) => handlers.current.setHotspot(h),
          onRenderMode: (m) => handlers.current.setRenderMode(m),
          onImmersiveChange: (m) => handlers.current.setImmersive(m),
        })
        engine = instance
        instance.registerSpaces(MOTO_MENDEZ_SPACES)
        engineRef.current = instance
        setEngineReady(true)
        void MotoMendezEngine.isXRSupported().then((ok) => {
          if (!cancelled) setXrSupported(ok)
        })
      })
      .catch((err) => {
        if (import.meta.env.DEV) console.error('[MotoMendezVR] Error al iniciar motor 3D', err)
        if (!cancelled) setEngineError('No se pudo iniciar el visor 3D (WebGL no disponible en este navegador).')
      })
    return () => {
      cancelled = true
      engine?.dispose()
      engineRef.current = null
      setEngineReady(false)
    }
  }, [])

  useEffect(() => {
    const engine = engineRef.current
    if (!engine) return
    let alive = true
    setLoading(true)
    engine
      .loadSpace(space, pastRef.current)
      .catch((err) => {
        if (import.meta.env.DEV) console.error(err)
        notify('No se pudo cargar este ambiente.')
      })
      .finally(() => alive && setLoading(false))
    return () => {
      alive = false
    }
  }, [space, engineReady, notify])

  useEffect(() => {
    engineRef.current?.setPast(past)
  }, [past])

  useEffect(() => {
    if (!loading || !started) {
      setShowLoading(false)
      return
    }
    const t = window.setTimeout(() => setShowLoading(true), 220)
    return () => window.clearTimeout(t)
  }, [loading, started])

  useEffect(() => {
    if (!started) return
    engineRef.current?.setPreloadEnabled(true)
    const t = window.setTimeout(() => setShowHints(false), 6500)
    return () => window.clearTimeout(t)
  }, [started])

  /* ------------------------------ Acciones ------------------------------ */
  const enter = () => {
    unlockNarration()
    setStarted(true)
    engineRef.current?.playGuideGreeting()
    guideRef.current?.play()
  }

  const toggleGyro = async () => {
    const engine = engineRef.current
    if (!engine || gyroBusy) return
    if (gyroOn) {
      engine.disableGyro()
      setGyroOn(false)
      return
    }
    setGyroBusy(true)
    const ok = await engine.enableGyro()
    setGyroBusy(false)
    setGyroOn(ok)
    notify(ok ? 'Giroscopio activo: mueve el celular para mirar alrededor.' : 'Este dispositivo no ofrece giroscopio o el permiso fue denegado.')
  }

  const enterVR = async () => {
    const engine = engineRef.current
    if (!engine) return
    if (xrSupported) {
      const ok = await engine.enterXR()
      if (ok) return
    }
    const ok = await engine.setCardboard(true)
    if (ok) {
      setGyroOn(true)
      notify('Modo gafas VR: coloca el celular en tu visor. Mira un punto dorado 2 s para activarlo.')
    } else notify('El modo gafas necesita un celular con giroscopio.')
  }

  const exitCardboard = async () => {
    await engineRef.current?.setCardboard(false)
  }

  const togglePast = () => {
    setPast((p) => {
      const next = !p
      if (next) notify(space.past.caption)
      return next
    })
  }

  const immersiveUiHidden = immersive !== 'none'
  const controlsVisible = started && !immersiveUiHidden

  // Altura del bloque inferior (guía, 1820 y leyenda) para ubicar el chat sin taparlo.
  useEffect(() => {
    const el = bottomControlsRef.current
    if (!el || !controlsVisible) return
    const update = () => setBottomControlsHeight(el.getBoundingClientRect().height)
    update()
    const observer = new ResizeObserver(update)
    observer.observe(el)
    window.addEventListener('resize', update)
    return () => {
      observer.disconnect()
      window.removeEventListener('resize', update)
    }
  }, [controlsVisible])

  return (
    <div className="mm-root fixed inset-0 overflow-hidden bg-tierra-950 font-sans text-crema-100 select-none">
      {/* Escena 3D */}
      <div ref={containerRef} className="absolute inset-0" aria-label={`Vista 3D: ${space.name}`} role="img" />
      <div ref={labelsRef} className="mm-labels pointer-events-none absolute inset-0 overflow-hidden" />

      {/* Viñeta y velo de época */}
      <div
        className="pointer-events-none absolute inset-0 transition-opacity duration-700"
        style={{
          opacity: past ? 1 : 0,
          background:
            'radial-gradient(ellipse at center, transparent 45%, rgba(40,18,8,0.55) 80%, rgba(20,8,4,0.85) 100%)',
        }}
      />
      <div
        className="pointer-events-none absolute inset-0 transition-opacity duration-500"
        style={{
          opacity: immersiveUiHidden ? 0 : 1,
          background: 'linear-gradient(to bottom, rgba(20,11,8,0.55) 0%, transparent 18%, transparent 62%, rgba(20,11,8,0.7) 100%)',
        }}
      />

      {/* Transición entre salas */}
      <div
        className={`pointer-events-none absolute inset-0 z-30 flex items-center justify-center bg-tierra-950/80 backdrop-blur-sm transition-opacity duration-500 ${
          loading && started && showLoading ? 'opacity-100' : 'opacity-0'
        }`}
      >
        <div className="flex flex-col items-center gap-3">
          <div className="mm-spinner" />
          <p className="font-serif text-lg text-oro-300">{space.name}</p>
        </div>
      </div>

      {controlsVisible && (
        <>
          <Header
            space={space}
            gyroOn={gyroOn}
            gyroBusy={gyroBusy}
            xrSupported={xrSupported}
            onMap={() => setMapOpen(true)}
            onGyro={toggleGyro}
            onVR={enterVR}
          />

          {/* Chips de estado (se ocultan con el chat abierto para no solaparse con su panel) */}
          <div
            className={`absolute inset-x-0 z-10 flex-col items-center gap-2 px-4 ${chatOpen ? 'hidden' : 'flex'}`}
            style={{ top: 'calc(env(safe-area-inset-top) + 76px)' }}
          >
            <div className="flex items-center gap-2">
              <span className="glass flex items-center gap-1.5 rounded-full px-3 py-1 text-[10px] font-semibold tracking-[0.14em] text-oro-300 uppercase">
                <Icon name={renderMode === 'panorama' ? 'photo' : 'cube'} size={12} />
                {renderMode === 'panorama'
                  ? space.panorama.equirectangular || (space.panorama.cylindrical && space.panorama.hfov >= 359)
                    ? 'Panorámica 360°'
                    : space.panorama.cylindrical
                      ? 'Panorámica real'
                      : 'Foto real inmersiva 3D'
                  : renderMode === 'splat'
                    ? '3D Gaussian Splat'
                    : 'Modelo 3D'}
              </span>
              {gyroOn && (
                <span className="glass flex items-center gap-1.5 rounded-full px-3 py-1 text-[10px] font-semibold tracking-[0.14em] text-oro-300 uppercase">
                  <Icon name="gyro" size={12} /> 360° giroscopio
                </span>
              )}
            </div>
            {past && (
              <span className="mm-fade-in rounded-full border border-oro-400/30 bg-vino-700/70 px-3 py-1 text-[10px] font-medium tracking-wide text-crema-50 backdrop-blur-md">
                Recreación histórica interpretativa · 1820
              </span>
            )}
          </div>

          {/* Ayudas de gesto */}
          {showHints && (
            <div className="mm-fade-in pointer-events-none absolute inset-x-0 top-1/2 z-10 flex -translate-y-1/2 justify-center px-8">
              <div className="glass flex max-w-xs flex-col items-center gap-2 rounded-2xl px-5 py-4 text-center text-xs leading-relaxed text-crema-100/90">
                <Icon name="hand" size={26} className="mm-swipe text-oro-300" />
                <p>
                  <b className="text-oro-300">Arrastra</b> para mirar · <b className="text-oro-300">pellizca</b> para acercar
                  <br />
                  Toca los <b className="text-oro-300">puntos dorados</b> del suelo para avanzar
                </p>
              </div>
            </div>
          )}
        </>
      )}

      {/* Controles inferiores: la guía queda montada siempre para que la narración siga activa */}
      <div
        ref={bottomControlsRef}
        className={`absolute inset-x-0 bottom-0 z-20 flex-col gap-3 px-3 ${controlsVisible ? 'flex' : 'hidden'}`}
        style={{ paddingBottom: 'calc(env(safe-area-inset-bottom) + 10px)' }}
      >
        {controlsVisible && (
          <div className={`flex items-end gap-3 ${JOYSTICK_ENABLED ? 'justify-between' : 'justify-end'}`}>
            {JOYSTICK_ENABLED && <Joystick onMove={(x, y) => engineRef.current?.setMove(x, y)} />}
            <TimeTravelToggle past={past} onToggle={togglePast} />
          </div>
        )}
        <GuidePlayer
          ref={guideRef}
          title={space.guide.title}
          guide={space.guide}
          started={started}
          visible={controlsVisible}
          onNarrationState={(playing) => engineRef.current?.setGuideNarrating(playing)}
        />
        {controlsVisible && (
          <p className="text-center text-[10px] tracking-[0.18em] text-crema-100/45 uppercase">
            «San Lorenzo te conquista» · Huella Chapaca
          </p>
        )}
      </div>

      {/* Modo gafas: salir */}
      {immersive === 'cardboard' && (
        <button
          type="button"
          onClick={exitCardboard}
          className="glass absolute top-3 left-1/2 z-40 flex -translate-x-1/2 items-center gap-2 rounded-full px-4 py-2 text-xs font-semibold"
        >
          <Icon name="close" size={14} /> Salir del modo gafas
        </button>
      )}

      {/* Guía conversacional con IA (texto; independiente del reproductor de narración) */}
      {started && (
        <GuideChat
          spaceId={space.id}
          spaceName={space.shortName}
          greeting={space.guide.chat.greeting}
          suggestions={space.guide.chat.suggestions}
          hiddenByUi={!controlsVisible || mapOpen || hotspot !== null}
          bottomOffset={bottomControlsHeight + 8}
          open={chatOpen}
          onOpenChange={setChatOpen}
        />
      )}

      {hotspot && <HotspotModal hotspot={hotspot} past={past} onClose={() => setHotspot(null)} />}
      {mapOpen && <MapSheet current={spaceId} onSelect={navigate} onClose={() => setMapOpen(false)} />}

      {toast && (
        <div
          className="mm-fade-in glass pointer-events-none absolute inset-x-4 z-50 mx-auto max-w-sm rounded-2xl px-4 py-3 text-center text-xs leading-relaxed text-crema-50"
          style={{ top: 'calc(env(safe-area-inset-top) + 130px)' }}
          role="status"
        >
          {toast}
        </div>
      )}

      {!started && <Intro onEnter={enter} ready={engineReady} error={engineError} />}
    </div>
  )
}

/* ========================================================================== */
/*  Cabecera                                                                   */
/* ========================================================================== */

function Header(props: {
  space: MotoMendezSpace
  gyroOn: boolean
  gyroBusy: boolean
  xrSupported: boolean
  onMap: () => void
  onGyro: () => void
  onVR: () => void
}) {
  const { space } = props
  return (
    <header className="absolute inset-x-0 top-0 z-20 px-3" style={{ paddingTop: 'calc(env(safe-area-inset-top) + 10px)' }}>
      <div className="glass flex items-center gap-2 rounded-2xl py-2 pr-2 pl-3">
        <button type="button" onClick={props.onMap} className="min-w-0 flex-1 text-left" aria-label="Abrir mapa del recorrido">
          <p className="truncate text-[9px] font-semibold tracking-[0.2em] text-oro-400 uppercase">
            Huella Chapaca · Casa del Moto Méndez
          </p>
          <p className="flex items-center gap-1 truncate font-serif text-[15px] leading-tight text-crema-50">
            <span className="text-oro-300/80">{space.order}/7</span>
            <span className="truncate">{space.name}</span>
            <Icon name="chevron-down" size={14} className="shrink-0 text-oro-300" />
          </p>
        </button>
        <IconButton label="Mapa del recorrido" icon="map" onClick={props.onMap} />
        <IconButton
          label={props.gyroOn ? 'Desactivar giroscopio' : 'Activar giroscopio'}
          icon="gyro"
          active={props.gyroOn}
          busy={props.gyroBusy}
          onClick={props.onGyro}
        />
        <IconButton label={props.xrSupported ? 'Entrar en modo VR (WebXR)' : 'Modo gafas VR'} icon="vr" onClick={props.onVR} />
      </div>
    </header>
  )
}

function IconButton(props: { label: string; icon: Parameters<typeof Icon>[0]['name']; onClick: () => void; active?: boolean; busy?: boolean }) {
  return (
    <button
      type="button"
      aria-label={props.label}
      title={props.label}
      aria-pressed={props.active}
      onClick={props.onClick}
      className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border transition active:scale-95 ${
        props.active
          ? 'border-oro-400/60 bg-oro-400/20 text-oro-300'
          : 'border-crema-100/10 bg-crema-100/5 text-crema-100/85 hover:bg-crema-100/10'
      } ${props.busy ? 'animate-pulse' : ''}`}
    >
      <Icon name={props.icon} size={19} />
    </button>
  )
}

/* ========================================================================== */
/*  Joystick virtual                                                           */
/* ========================================================================== */

function Joystick({ onMove }: { onMove: (x: number, y: number) => void }) {
  const baseRef = useRef<HTMLDivElement>(null)
  const onMoveRef = useRef(onMove)
  onMoveRef.current = onMove
  const [knob, setKnob] = useState({ x: 0, y: 0, active: false })
  const R = 30

  useEffect(() => () => onMoveRef.current(0, 0), [])

  const update = (e: RPointerEvent) => {
    const rect = baseRef.current!.getBoundingClientRect()
    let dx = e.clientX - (rect.left + rect.width / 2)
    let dy = e.clientY - (rect.top + rect.height / 2)
    const d = Math.hypot(dx, dy)
    if (d > R) {
      dx = (dx / d) * R
      dy = (dy / d) * R
    }
    setKnob({ x: dx, y: dy, active: true })
    onMove(dx / R, -dy / R)
  }
  const end = () => {
    setKnob({ x: 0, y: 0, active: false })
    onMove(0, 0)
  }

  return (
    <div
      ref={baseRef}
      role="slider"
      aria-label="Joystick: desplazarse por la sala"
      aria-valuenow={0}
      className={`relative flex h-[84px] w-[84px] shrink-0 touch-none items-center justify-center rounded-full border border-crema-100/15 bg-tierra-900/35 backdrop-blur-md transition-opacity ${
        knob.active ? 'opacity-100' : 'opacity-70'
      }`}
      onPointerDown={(e) => {
        e.currentTarget.setPointerCapture(e.pointerId)
        update(e)
      }}
      onPointerMove={(e) => knob.active && update(e)}
      onPointerUp={end}
      onPointerCancel={end}
    >
      <span className="absolute top-1.5 text-[8px] text-crema-100/40">▲</span>
      <span className="absolute bottom-1.5 text-[8px] text-crema-100/40">▼</span>
      <div
        className="h-9 w-9 rounded-full border border-oro-400/60 bg-gradient-to-br from-oro-300/80 to-madera-600/80 shadow-lg"
        style={{
          transform: `translate(${knob.x}px, ${knob.y}px)`,
          transition: knob.active ? 'none' : 'transform 180ms ease-out',
        }}
      />
    </div>
  )
}

/* ========================================================================== */
/*  Selector Presente / 1820                                                   */
/* ========================================================================== */

function TimeTravelToggle({ past, onToggle }: { past: boolean; onToggle: () => void }) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={past}
      aria-label="Viajar al pasado (1820)"
      onClick={onToggle}
      className={`group flex items-center gap-2.5 rounded-2xl border py-2 pr-2 pl-3 shadow-xl backdrop-blur-md transition active:scale-[0.98] ${
        past ? 'mm-glow border-oro-400/70 bg-vino-700/80' : 'border-oro-400/35 bg-tierra-900/60'
      }`}
    >
      <div className="text-right leading-tight whitespace-nowrap">
        <p className="text-[9px] font-semibold tracking-[0.16em] text-oro-300 uppercase">{past ? 'Estás en 1820' : 'Viajar al pasado'}</p>
        <p className="font-serif text-sm text-crema-50">{past ? 'Volver al presente' : 'Ver la casa en 1820'}</p>
      </div>
      <span className={`relative flex h-8 w-[58px] items-center rounded-full border border-oro-400/40 transition-colors ${past ? 'bg-oro-400/30' : 'bg-crema-100/10'}`}>
        <span
          className="absolute flex h-6 w-6 items-center justify-center rounded-full bg-gradient-to-br from-oro-300 to-oro-500 text-tierra-950 shadow transition-transform duration-300"
          style={{ transform: `translateX(${past ? 29 : 3}px)` }}
        >
          <Icon name="clock" size={14} />
        </span>
      </span>
    </button>
  )
}

/* ========================================================================== */
/*  Guía virtual                                                               */
/* ========================================================================== */

const GuidePlayer = forwardRef<
  GuidePlayerHandle,
  {
    title: string
    guide: MotoMendezSpace['guide']
    started: boolean
    visible: boolean
    onNarrationState: (playing: boolean) => void
  }
>(function GuidePlayer({ title, guide, started, visible, onNarrationState }, ref) {
  const [collapsed, setCollapsed] = useState(false)
  const [cc, setCc] = useState(true)
  //Mio
  const [subtitleLang, setSubtitleLang] = useState<'es' | 'en'>('es')
  const barRef = useRef<HTMLDivElement>(null)
  const n = useGuideNarration(guide, { autoplay: started })
  const unavailable = n.source === 'none'

  useEffect(() => {
    onNarrationState(n.playing)
  }, [n.playing, onNarrationState])

  useImperativeHandle(ref, () => ({ play: n.play }), [n.play])

  const seekFrom = (clientX: number) => {
    const rect = barRef.current!.getBoundingClientRect()
    n.seek((clientX - rect.left) / rect.width)
  }

  if (!visible || !started) return null

  if (collapsed) {
    return (
      <div className="flex justify-center">
        <button
          type="button"
          onClick={() => setCollapsed(false)}
          className="glass flex items-center gap-2 rounded-full py-2 pr-4 pl-2 text-xs font-medium"
        >
          <span className="flex h-7 w-7 items-center justify-center rounded-full bg-oro-400 text-tierra-950">
            <Icon name={n.playing ? 'volume' : 'play'} size={13} />
          </span>
          Guía virtual
        </button>
      </div>
    )
  }

  return (
    <section className="glass mx-auto w-full max-w-lg rounded-2xl px-3 pt-2.5 pb-3" aria-label="Guía virtual">
      <div className="flex items-center gap-2.5">
        <button
          type="button"
          onClick={n.toggle}
          disabled={unavailable}
          aria-label={n.playing ? 'Pausar narración' : 'Reproducir narración'}
          className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-gradient-to-br from-oro-300 to-oro-500 text-tierra-950 shadow-lg transition active:scale-95 disabled:opacity-40"
        >
          <Icon name={n.playing ? 'pause' : 'play'} size={16} />
        </button>
        <div className="min-w-0 flex-1">
          <p className="truncate text-[11px] leading-tight">
            <span className="font-semibold tracking-wide text-oro-300 uppercase">Guía virtual · </span>
            <span className="text-crema-50">{title}</span>
          </p>
          <div className="mt-1.5 flex items-center gap-2">
            <div
              ref={barRef}
              role="slider"
              aria-label="Progreso de la narración"
              aria-valuemin={0}
              aria-valuemax={100}
              aria-valuenow={Math.round(n.progress * 100)}
              className="relative h-4 flex-1 cursor-pointer touch-none"
              onPointerDown={(e) => {
                e.currentTarget.setPointerCapture(e.pointerId)
                seekFrom(e.clientX)
              }}
              onPointerMove={(e) => e.buttons && seekFrom(e.clientX)}
            >
              <div className="absolute inset-x-0 top-1/2 h-1 -translate-y-1/2 rounded-full bg-crema-100/15" />
              <div
                className="absolute top-1/2 left-0 h-1 -translate-y-1/2 rounded-full bg-gradient-to-r from-vino-500 to-oro-400"
                style={{ width: `${n.progress * 100}%` }}
              />
              <div
                className="absolute top-1/2 h-3 w-3 -translate-x-1/2 -translate-y-1/2 rounded-full bg-oro-300 shadow"
                style={{ left: `${n.progress * 100}%` }}
              />
            </div>
            <span className="w-[68px] shrink-0 text-right text-[10px] text-crema-100/60 tabular-nums">
              {formatTime(n.time)} / {formatTime(n.total)}
            </span>
          </div>
        </div>
        <div className="flex shrink-0 items-center">
          <SmallButton
            label={n.muted ? 'Activar sonido' : 'Silenciar'}
            icon={n.muted ? 'mute' : 'volume'}
            onClick={() => n.setMuted(!n.muted)}
          />

          <SmallButton
            label="Subtítulos"
            icon="cc"
            active={cc}
            onClick={() => setCc(!cc)}
          />

          {cc && (
            <button
              type="button"
              onClick={() =>
                setSubtitleLang((lang) => (lang === 'es' ? 'en' : 'es'))
              }
              className="rounded-lg px-1.5 py-1 text-[10px] font-bold text-oro-300"
              title="Cambiar idioma de subtítulos"
              aria-label="Cambiar idioma de subtítulos"
            >
              {subtitleLang.toUpperCase()}
            </button>
          )}

          <SmallButton
            label="Minimizar guía"
            icon="chevron-down"
            onClick={() => setCollapsed(true)}
          />
        </div>
      </div>
      {cc && (
        <p
          key={`${subtitleLang}-${n.cueText}`}
          className="mm-fade-in mt-2 line-clamp-3 min-h-[2.5em] px-1 text-[13px] leading-snug text-crema-50/95"
          aria-live="polite"
        >
          {unavailable
            ? 'La narración por voz no está disponible en este navegador.'
            : `«${
                subtitleLang === 'en'
                  ? guide.cues[n.cueIndex]?.textEn || n.cueText
                  : n.cueText
              }»`}
        </p>
      )}
      {n.source === 'tts' && import.meta.env.DEV && (
        <p className="mt-1 px-1 text-[9px] tracking-wide text-crema-100/35 uppercase">Voz sintetizada · agrega el .mp3 para la narración original</p>
      )}
    </section>
  )
})

function SmallButton(props: { label: string; icon: Parameters<typeof Icon>[0]['name']; onClick: () => void; active?: boolean }) {
  return (
    <button
      type="button"
      aria-label={props.label}
      title={props.label}
      onClick={props.onClick}
      className={`flex h-8 w-8 items-center justify-center rounded-lg transition active:scale-95 ${
        props.active === false ? 'text-crema-100/35' : props.active ? 'text-oro-300' : 'text-crema-100/80'
      }`}
    >
      <Icon name={props.icon} size={17} />
    </button>
  )
}

/* ========================================================================== */
/*  Tarjeta de hotspot                                                         */
/* ========================================================================== */

function HotspotModal({ hotspot, past, onClose }: { hotspot: InfoHotspot; past: boolean; onClose: () => void }) {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && onClose()
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [onClose])

  return (
    <div className="fixed inset-0 z-40 flex items-end justify-center sm:items-center" role="dialog" aria-modal="true" aria-label={hotspot.title}>
      <button type="button" aria-label="Cerrar" className="mm-fade-in absolute inset-0 bg-tierra-950/60 backdrop-blur-[2px]" onClick={onClose} />
      <article className="mm-sheet relative max-h-[82vh] w-full max-w-md overflow-hidden rounded-t-3xl border border-oro-400/20 bg-tierra-900/95 shadow-2xl sm:rounded-3xl">
        <div className="relative aspect-[16/10] w-full overflow-hidden bg-tierra-800">
          <img
            src={hotspot.image}
            alt={hotspot.title}
            className="h-full w-full object-cover"
            style={{ objectPosition: hotspot.imagePosition ?? 'center', filter: past ? 'sepia(0.6) saturate(0.85)' : undefined }}
            loading="lazy"
            decoding="async"
          />
          <div className="absolute inset-0 bg-gradient-to-t from-tierra-900 via-transparent to-transparent" />
          <button
            type="button"
            onClick={onClose}
            aria-label="Cerrar tarjeta"
            className="glass absolute top-3 right-3 flex h-9 w-9 items-center justify-center rounded-full"
          >
            <Icon name="close" size={16} />
          </button>
          <span className="absolute bottom-3 left-4 flex items-center gap-1.5 rounded-full bg-vino-700/90 px-3 py-1 text-[10px] font-semibold tracking-wider text-oro-300 uppercase">
            <Icon name={hotspot.icon} size={12} /> {hotspot.date}
          </span>
        </div>
        <div className="max-h-[42vh] overflow-y-auto px-5 pt-3 pb-[calc(env(safe-area-inset-bottom)+20px)]">
          <h2 className="font-serif text-2xl leading-tight text-crema-50">{hotspot.title}</h2>
          <div className="my-3 h-px w-12 bg-gradient-to-r from-oro-400 to-transparent" />
          <p className="text-sm leading-relaxed text-crema-100/85">{hotspot.description}</p>
          {past && <p className="mt-3 text-[11px] text-oro-300/80 italic">Recreación histórica interpretativa.</p>}
        </div>
      </article>
    </div>
  )
}

/* ========================================================================== */
/*  Mapa del recorrido                                                         */
/* ========================================================================== */

function MapSheet({ current, onSelect, onClose }: { current: SpaceId; onSelect: (id: SpaceId) => void; onClose: () => void }) {
  const neighbors = useMemo(() => new Set(SPACES_BY_ID[current].nav.map((n) => n.target)), [current])
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && onClose()
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [onClose])
  return (
    <div className="fixed inset-0 z-40 flex items-end justify-center sm:items-center" role="dialog" aria-modal="true" aria-label="Mapa del recorrido">
      <button type="button" aria-label="Cerrar" className="mm-fade-in absolute inset-0 bg-tierra-950/60 backdrop-blur-[2px]" onClick={onClose} />
      <section className="mm-sheet relative max-h-[86vh] w-full max-w-md overflow-y-auto rounded-t-3xl border border-oro-400/20 bg-tierra-900/95 px-4 pt-4 pb-[calc(env(safe-area-inset-bottom)+18px)] shadow-2xl sm:rounded-3xl">
        <div className="mb-3 flex items-center justify-between">
          <div>
            <p className="text-[10px] font-semibold tracking-[0.2em] text-oro-400 uppercase">Mapa del recorrido</p>
            <h2 className="font-serif text-xl text-crema-50">Casa del Moto Méndez</h2>
          </div>
          <button type="button" onClick={onClose} aria-label="Cerrar mapa" className="glass flex h-9 w-9 items-center justify-center rounded-full">
            <Icon name="close" size={16} />
          </button>
        </div>

        {/* Plano esquemático */}
        <div className="relative mb-4 aspect-[5/3] w-full overflow-hidden rounded-2xl border border-oro-400/15 bg-[radial-gradient(circle_at_30%_70%,rgba(133,38,56,0.25),transparent_60%),linear-gradient(135deg,#2d1b14,#1f130e)]">
          <svg viewBox="0 0 100 100" preserveAspectRatio="none" className="absolute inset-0 h-full w-full">
            {MAP_LINKS.map(([a, b]) => {
              const A = SPACES_BY_ID[a].map
              const B = SPACES_BY_ID[b].map
              return (
                <line key={`${a}-${b}`} x1={A.x} y1={A.y} x2={B.x} y2={B.y} stroke="rgba(226,189,115,0.35)" strokeWidth={0.7} strokeDasharray="2 1.5" vectorEffect="non-scaling-stroke" />
              )
            })}
          </svg>
          {MOTO_MENDEZ_SPACES.map((s) => {
            const active = s.id === current
            const style: CSSProperties = { left: `${s.map.x}%`, top: `${s.map.y}%` }
            return (
              <button
                key={s.id}
                type="button"
                onClick={() => onSelect(s.id)}
                style={style}
                className="absolute flex -translate-x-1/2 -translate-y-1/2 flex-col items-center gap-0.5"
                aria-label={`Ir a ${s.name}`}
              >
                <span
                  className={`flex h-7 w-7 items-center justify-center rounded-full border text-[11px] font-bold ${
                    active
                      ? 'mm-glow border-oro-300 bg-oro-400 text-tierra-950'
                      : neighbors.has(s.id)
                        ? 'border-oro-400/70 bg-vino-700 text-crema-50'
                        : 'border-crema-100/25 bg-tierra-800 text-crema-100/80'
                  }`}
                >
                  {s.order}
                </span>
                <span className="rounded bg-tierra-950/70 px-1 text-[9px] whitespace-nowrap text-crema-100/90">{s.shortName}</span>
              </button>
            )
          })}
          <span className="absolute bottom-1.5 left-2 text-[8px] tracking-widest text-crema-100/40 uppercase">Calle · esquina</span>
        </div>

        {/* Lista de ambientes */}
        <ul className="grid grid-cols-1 gap-2">
          {MOTO_MENDEZ_SPACES.map((s) => {
            const active = s.id === current
            return (
              <li key={s.id}>
                <button
                  type="button"
                  onClick={() => onSelect(s.id)}
                  className={`flex w-full items-center gap-3 rounded-2xl border p-2 text-left transition active:scale-[0.99] ${
                    active ? 'border-oro-400/60 bg-oro-400/10' : 'border-crema-100/10 bg-crema-100/[0.03] hover:bg-crema-100/[0.07]'
                  }`}
                >
                  <img
                    src={s.thumbnail ?? s.image}
                    alt=""
                    width={56}
                    height={56}
                    loading="lazy"
                    decoding="async"
                    className="h-14 w-14 shrink-0 rounded-xl object-cover"
                  />
                  <div className="min-w-0 flex-1">
                    <p className="text-[9px] font-semibold tracking-[0.16em] text-oro-400 uppercase">
                      {s.order} · {s.level}
                    </p>
                    <p className="truncate font-serif text-[15px] text-crema-50">{s.name}</p>
                    <p className="line-clamp-1 text-[11px] text-crema-100/60">{s.summary}</p>
                  </div>
                  {active ? (
                    <span className="shrink-0 rounded-full bg-oro-400 px-2 py-0.5 text-[9px] font-bold text-tierra-950 uppercase">Aquí</span>
                  ) : (
                    <Icon name="pin" size={16} className="shrink-0 text-oro-300/70" />
                  )}
                </button>
              </li>
            )
          })}
        </ul>
      </section>
    </div>
  )
}

/* ========================================================================== */
/*  Portada                                                                    */
/* ========================================================================== */

function Intro({ onEnter, ready, error }: { onEnter: () => void; ready: boolean; error: string | null }) {
  return (
    <div className="absolute inset-0 z-50 flex flex-col justify-end overflow-hidden bg-tierra-950">
      <img
        src="/images/moto-mendez/intro-fachada.webp"
        srcSet="/images/moto-mendez/intro-fachada-s.webp 960w, /images/moto-mendez/intro-fachada-m.webp 1280w, /images/moto-mendez/intro-fachada.webp 1920w"
        sizes="100vw"
        alt="Fachada de la Casa del Moto Méndez"
        decoding="async"
        fetchPriority="high"
        className="mm-kenburns absolute inset-0 h-full w-full object-cover"
      />
      <div className="absolute inset-0 bg-gradient-to-t from-tierra-950 via-tierra-950/70 to-tierra-950/10" />
      <div className="relative px-6 pb-[calc(env(safe-area-inset-bottom)+28px)]">
        <p className="mb-2 text-[10px] font-semibold tracking-[0.28em] text-oro-400 uppercase">Huella Chapaca · San Lorenzo, Tarija</p>
        <h1 className="font-serif text-4xl leading-[1.05] text-crema-50">
          Casa del
          <br />
          Moto Méndez
        </h1>
        <p className="mt-2 text-sm text-crema-100/75">Museo Histórico · Recorrido 3D y Realidad Virtual</p>
        <div className="my-5 h-px w-16 bg-gradient-to-r from-oro-400 to-transparent" />
        <ul className="mb-6 grid grid-cols-2 gap-2 text-[11px] text-crema-100/80">
          {[
            ['cube', '7 ambientes en 360°'],
            ['clock', 'Viaje a 1820'],
            ['volume', 'Guía narrada'],
            ['vr', 'Gafas VR y giroscopio'],
          ].map(([icon, text]) => (
            <li key={text} className="glass flex items-center gap-2 rounded-xl px-3 py-2">
              <Icon name={icon as Parameters<typeof Icon>[0]['name']} size={15} className="text-oro-300" />
              {text}
            </li>
          ))}
        </ul>
        {error ? (
          <div className="glass rounded-2xl border-vino-500/50 px-4 py-3 text-center text-xs text-crema-50" role="alert">
            <p>{error}</p>
            <button
              type="button"
              onClick={() => window.location.reload()}
              className="mt-2 rounded-xl bg-vino-700 px-4 py-1.5 text-[11px] font-semibold text-crema-50"
            >
              Reintentar
            </button>
          </div>
        ) : (
          <button
            type="button"
            onClick={onEnter}
            disabled={!ready}
            className="mm-glow flex w-full items-center justify-center gap-2 rounded-2xl bg-gradient-to-r from-vino-700 to-vino-600 py-4 font-serif text-lg text-crema-50 shadow-2xl transition active:scale-[0.99] disabled:opacity-60"
          >
            {ready ? 'Entrar y recorrer la casa' : 'Preparando recorrido 360°…'}
            <Icon name="arrow" size={18} className="rotate-90 text-oro-300" />
          </button>
        )}
        <p className="mt-4 text-center text-[11px] tracking-[0.22em] text-oro-300/80 uppercase">«San Lorenzo te conquista»</p>
      </div>
    </div>
  )
}
