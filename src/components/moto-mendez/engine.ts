import * as THREE from 'three'
import { StereoEffect } from 'three/examples/jsm/effects/StereoEffect.js'
import type {
  InfoHotspot,
  ModelSource,
  MotoMendezSpace,
  NavHotspot,
  PanoramaConfig,
  SpaceId,
} from '../../data/motoMendezSpaces'
import { iconSvg } from './icons'

/**
 * Motor 3D de la Casa del Moto Méndez.
 *
 * - Intenta cargar un Gaussian Splat (.spz / .ply vía @sparkjsdev/spark) o un .glb.
 * - Si no existe, construye automáticamente un «entorno fotográfico inmersivo»:
 *   la foto real se proyecta sobre una superficie curva con suelo, muro y techo
 *   (profundidad + paralaje al desplazarse) envuelta en un fondo 360° difuminado.
 * - Controles: arrastre, pellizco, rueda, teclado, joystick, giroscopio,
 *   WebXR (immersive-vr) y modo gafas estéreo (cardboard) con selección por mirada.
 */

export type RenderMode = 'panorama' | 'splat' | 'glb'

export interface EngineEvents {
  onNavigate: (target: SpaceId) => void
  onHotspot: (hotspot: InfoHotspot) => void
  onRenderMode: (mode: RenderMode) => void
  onImmersiveChange: (mode: 'none' | 'xr' | 'cardboard') => void
}

const EYE_HEIGHT = 1.6
const DEG = Math.PI / 180
const GAZE_DWELL = 1.6 // segundos mirando un punto para activarlo en VR
const MOVE_SPEED = 1.5 // m/s
const GYRO_CAM_Q = new THREE.Quaternion(-Math.SQRT1_2, 0, 0, Math.SQRT1_2)
const Z_AXIS = new THREE.Vector3(0, 0, 1)
const Y_AXIS = new THREE.Vector3(0, 1, 0)

const clamp = (v: number, a: number, b: number) => Math.min(b, Math.max(a, v))

/* -------------------------------------------------------------------------- */
/*  Superficie fotográfica con profundidad (modo de respaldo)                  */
/* -------------------------------------------------------------------------- */

interface ProfilePoint {
  r: number
  y: number
  s: number
}

/**
 * Perfil (radio, altura) de la superficie: suelo → esquina redondeada → muro →
 * esquina → techo. Se revoluciona en el ángulo horizontal que cubre la foto.
 */
class PhotoSurface {
  private pts: ProfilePoint[] = []
  private total = 0
  readonly hfov: number

  constructor(
    readonly cfg: PanoramaConfig,
    aspect: number,
  ) {
    const R = cfg.radius
    this.hfov = cfg.hfov * DEG
    const L = (R * this.hfov) / aspect
    let Lf = Math.min(cfg.floorRatio * L, R - 1.1)
    let Lc = Math.min(cfg.ceilingRatio * L, R - 1.1)
    let Lw = L - Lf - Lc
    if (Lw < 2) {
      const k = (L - 2) / (Lf + Lc)
      Lf *= k
      Lc *= k
      Lw = 2
    }
    const floorY = -EYE_HEIGHT
    const top = floorY + Lw
    const rc = Math.min(1.1, Lf * 0.45, Lw * 0.25)
    const rc2 = Math.min(1.1, Lc * 0.45, Lw * 0.25)

    const raw: { r: number; y: number }[] = []
    raw.push({ r: R - Lf, y: floorY })
    raw.push({ r: R - rc, y: floorY })
    for (let i = 1; i <= 10; i++) {
      const a = -Math.PI / 2 + (i / 10) * (Math.PI / 2)
      raw.push({ r: R - rc + rc * Math.cos(a), y: floorY + rc + rc * Math.sin(a) })
    }
    raw.push({ r: R, y: top - rc2 })
    if (Lc > 0.05) {
      for (let i = 1; i <= 10; i++) {
        const a = (i / 10) * (Math.PI / 2)
        raw.push({ r: R - rc2 + rc2 * Math.cos(a), y: top - rc2 + rc2 * Math.sin(a) })
      }
      raw.push({ r: R - Lc, y: top })
    }
    let s = 0
    raw.forEach((p, i) => {
      if (i > 0) s += Math.hypot(p.r - raw[i - 1].r, p.y - raw[i - 1].y)
      this.pts.push({ ...p, s })
    })
    this.total = s
  }

  /** t: 0 = borde inferior de la foto, 1 = borde superior. */
  profile(t: number): { r: number; y: number } {
    const target = clamp(t, 0, 1) * this.total
    for (let i = 1; i < this.pts.length; i++) {
      const b = this.pts[i]
      if (b.s >= target) {
        const a = this.pts[i - 1]
        const k = (target - a.s) / Math.max(1e-6, b.s - a.s)
        return { r: a.r + (b.r - a.r) * k, y: a.y + (b.y - a.y) * k }
      }
    }
    const last = this.pts[this.pts.length - 1]
    return { r: last.r, y: last.y }
  }

  /** Punto 3D a partir de coordenadas de foto (u, v con origen arriba-izquierda). */
  point(u: number, vTop: number, inset = 1): THREE.Vector3 {
    const { r, y } = this.profile(1 - vTop)
    const theta = (u - 0.5) * this.hfov
    return new THREE.Vector3(Math.sin(theta) * r * inset, y, -Math.cos(theta) * r * inset)
  }

  buildGeometry(segU = 96, segV = 96): THREE.BufferGeometry {
    const positions: number[] = []
    const uvs: number[] = []
    const indices: number[] = []
    for (let j = 0; j <= segV; j++) {
      const t = j / segV
      const { r, y } = this.profile(t)
      for (let i = 0; i <= segU; i++) {
        const u = i / segU
        const theta = (u - 0.5) * this.hfov
        positions.push(Math.sin(theta) * r, y, -Math.cos(theta) * r)
        uvs.push(u, t)
      }
    }
    const row = segU + 1
    for (let j = 0; j < segV; j++) {
      for (let i = 0; i < segU; i++) {
        const a = j * row + i
        const b = a + 1
        const c = a + row
        const d = c + 1
        indices.push(a, b, c, b, d, c)
      }
    }
    const g = new THREE.BufferGeometry()
    g.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3))
    g.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2))
    g.setIndex(indices)
    return g
  }
}

/**
 * Superficie cilíndrica fiel para panorámicas de barrido horizontal (parciales o 360° cerradas).
 * Conserva las verticales arquitectónicas sin doblar suelo/techo ni mostrar bordes borrosos.
 */
class CylindricalSurface {
  readonly hfov: number
  readonly isLoop: boolean
  readonly height: number
  readonly halfVfov: number

  constructor(
    readonly cfg: PanoramaConfig,
    aspect: number,
    readonly radius = 20,
  ) {
    this.isLoop = cfg.hfov >= 359.5
    this.hfov = (this.isLoop ? 360 : cfg.hfov) * DEG
    this.height = (this.radius * this.hfov) / Math.max(0.25, aspect)
    this.halfVfov = Math.atan((this.height * 0.5) / this.radius)
  }

  /** Punto 3D sobre la pared cilíndrica a partir de (u, v) normalizados (origen arriba-izquierda). */
  point(u: number, vTop: number, inset = 0.95): THREE.Vector3 {
    const theta = (u - 0.5) * this.hfov
    const r = this.radius * inset
    const y = (0.5 - vTop) * this.height * inset
    return new THREE.Vector3(Math.sin(theta) * r, y, -Math.cos(theta) * r)
  }

  buildGeometry(segU = 96, segV = 8): THREE.BufferGeometry {
    const positions: number[] = []
    const uvs: number[] = []
    const indices: number[] = []
    for (let j = 0; j <= segV; j++) {
      const t = j / segV
      const y = (t - 0.5) * this.height
      for (let i = 0; i <= segU; i++) {
        const u = i / segU
        const theta = (u - 0.5) * this.hfov
        positions.push(Math.sin(theta) * this.radius, y, -Math.cos(theta) * this.radius)
        uvs.push(u, t)
      }
    }
    const row = segU + 1
    for (let j = 0; j < segV; j++) {
      for (let i = 0; i < segU; i++) {
        const a = j * row + i
        const b = a + 1
        const c = a + row
        const d = c + 1
        indices.push(a, b, c, b, d, c)
      }
    }
    const g = new THREE.BufferGeometry()
    g.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3))
    g.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2))
    g.setIndex(indices)
    return g
  }
}

/* -------------------------------------------------------------------------- */
/*  Material con «viaje al pasado» (sepia, luz de vela, grano)                */
/* -------------------------------------------------------------------------- */

const gradeVertex = /* glsl */ `
  varying vec2 vUv;
  void main() {
    vUv = uv;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }
`

const gradeFragment = /* glsl */ `
  uniform sampler2D map;
  uniform float uPast;
  uniform float uCandle;
  uniform float uTime;
  uniform float uFeather;
  uniform float uOpacity;
  varying vec2 vUv;

  float hash(vec2 p) { return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453); }

  void main() {
    vec4 tex = texture2D(map, vUv);
    vec3 col = tex.rgb;

    if (uPast > 0.0001) {
      float l = dot(col, vec3(0.299, 0.587, 0.114));
      vec3 sepia = vec3(l * 1.08 + 0.03, l * 0.9 + 0.015, l * 0.66);
      vec3 past = mix(col, sepia, 0.7);
      float flick = 0.93 + 0.05 * sin(uTime * 6.3 + sin(uTime * 11.7)) + 0.02 * sin(uTime * 23.0);
      past *= mix(vec3(1.0), vec3(1.16, 0.96, 0.72) * flick, uCandle);
      past = (past - 0.5) * 1.06 + 0.5;
      past += (hash(vUv * vec2(1733.0, 911.0) + fract(uTime)) - 0.5) * 0.045;
      col = mix(col, max(past, 0.0), uPast);
    }

    float a = 1.0;
    if (uFeather > 0.0) {
      a = smoothstep(0.0, uFeather, vUv.x) * smoothstep(1.0, 1.0 - uFeather, vUv.x)
        * smoothstep(0.0, uFeather * 0.35, vUv.y) * smoothstep(1.0, 1.0 - uFeather * 0.6, vUv.y);
    }
    gl_FragColor = vec4(col, a * uOpacity);
    #include <colorspace_fragment>
  }
`

function createGradeMaterial(map: THREE.Texture, feather: number, side: THREE.Side = THREE.FrontSide) {
  return new THREE.ShaderMaterial({
    uniforms: {
      map: { value: map },
      uPast: { value: 0 },
      uCandle: { value: 0 },
      uTime: { value: 0 },
      uFeather: { value: feather },
      uOpacity: { value: 1 },
    },
    vertexShader: gradeVertex,
    fragmentShader: gradeFragment,
    transparent: feather > 0,
    depthWrite: feather === 0,
    side,
  })
}

/* -------------------------------------------------------------------------- */
/*  Utilidades de texturas                                                     */
/* -------------------------------------------------------------------------- */

/** Fondo 360° difuminado generado desde la propia foto (sin ctx.filter: compatible con Safari). */
function createBackdropTexture(img: CanvasImageSource & { width: number; height: number }, hfovDeg: number) {
  const W = 256
  const H = 128
  const c = document.createElement('canvas')
  c.width = W
  c.height = H
  const ctx = c.getContext('2d')!
  ctx.drawImage(img, 0, 0, W, H)
  const span = clamp((W * hfovDeg) / 360, 48, W)
  const y0 = H * 0.2
  const h = H * 0.6
  const x0 = W / 2 - span / 2
  // Copias espejadas alrededor para un horizonte continuo.
  for (let k = -4; k <= 4; k++) {
    const x = x0 + k * span
    if (x > W || x + span < 0) continue
    ctx.save()
    if (k % 2 !== 0) {
      ctx.translate(x + span, 0)
      ctx.scale(-1, 1)
      ctx.drawImage(img, 0, y0, span, h)
    } else {
      ctx.drawImage(img, x, y0, span, h)
    }
    ctx.restore()
  }
  // Desenfoque por submuestreo.
  const small = document.createElement('canvas')
  small.width = 40
  small.height = 20
  const sctx = small.getContext('2d')!
  sctx.imageSmoothingEnabled = true
  sctx.drawImage(c, 0, 0, small.width, small.height)
  ctx.clearRect(0, 0, W, H)
  ctx.imageSmoothingEnabled = true
  ctx.imageSmoothingQuality = 'high'
  ctx.drawImage(small, 0, 0, W, H)
  // Oscurecer ligeramente para que la foto principal destaque.
  ctx.fillStyle = 'rgba(20, 10, 6, 0.28)'
  ctx.fillRect(0, 0, W, H)
  const tex = new THREE.CanvasTexture(c)
  tex.colorSpace = THREE.SRGBColorSpace
  return tex
}

function createMarkerTexture(kind: 'info' | 'nav') {
  const c = document.createElement('canvas')
  c.width = c.height = 128
  const ctx = c.getContext('2d')!
  ctx.beginPath()
  ctx.arc(64, 64, 54, 0, Math.PI * 2)
  ctx.fillStyle = kind === 'info' ? 'rgba(42, 20, 14, 0.82)' : 'rgba(107, 30, 46, 0.85)'
  ctx.fill()
  ctx.lineWidth = 7
  ctx.strokeStyle = '#e2bd73'
  ctx.stroke()
  ctx.fillStyle = '#f3e6cf'
  ctx.font = 'bold 64px system-ui, sans-serif'
  ctx.textAlign = 'center'
  ctx.textBaseline = 'middle'
  ctx.fillText(kind === 'info' ? 'i' : '➜', 64, 68)
  const tex = new THREE.CanvasTexture(c)
  tex.colorSpace = THREE.SRGBColorSpace
  return tex
}

function wrapText(ctx: CanvasRenderingContext2D, text: string, maxWidth: number): string[] {
  const words = text.split(/\s+/)
  const lines: string[] = []
  let line = ''
  for (const w of words) {
    const test = line ? `${line} ${w}` : w
    if (ctx.measureText(test).width > maxWidth && line) {
      lines.push(line)
      line = w
    } else line = test
  }
  if (line) lines.push(line)
  return lines
}

/* -------------------------------------------------------------------------- */
/*  Motor                                                                      */
/* -------------------------------------------------------------------------- */

interface LabelEntry {
  el: HTMLButtonElement
  world: THREE.Vector3
}

interface Target {
  object: THREE.Object3D
  activate: () => void
}

export class MotoMendezEngine {
  readonly renderer: THREE.WebGLRenderer
  private scene = new THREE.Scene()
  private camera: THREE.PerspectiveCamera
  private rig = new THREE.Group()
  private clock = new THREE.Clock()
  private stereo: StereoEffect
  private raycaster = new THREE.Raycaster()

  private spaceGroup: THREE.Group | null = null
  private guideGroup: THREE.Group | null = null
  private guideLoadPromise: Promise<void> | null = null
  private guideMixer: THREE.AnimationMixer | null = null
  private guideActions = new Map<string, THREE.AnimationAction>()
  private guideIdleAction: THREE.AnimationAction | null = null
  private guideTalkAction: THREE.AnimationAction | null = null
  private guideWaveAction: THREE.AnimationAction | null = null
  private guideIsTalking = false
  private guideGreetingPending = false
  private markers = new THREE.Group()
  private dust: THREE.Points
  private reticle: THREE.Group
  private reticleFill: THREE.Mesh
  private infoPanel: THREE.Mesh | null = null

  private textureCache = new Map<string, Promise<THREE.Texture>>()
  private backdropCache = new Map<string, THREE.Texture>()
  /** URLs de texturas usadas por la escena actual: nunca se expulsan del caché mientras están en pantalla. */
  private sceneUrls = new Set<string>()
  private existsCache = new Map<string, Promise<boolean>>()
  private gradeMaterials: THREE.ShaderMaterial[] = []
  private markerTextures = { info: createMarkerTexture('info'), nav: createMarkerTexture('nav') }
  private sparkRenderer: THREE.Object3D | null = null

  private space: MotoMendezSpace | null = null
  private surface: PhotoSurface | null = null
  private cylinder: CylindricalSurface | null = null
  private mode: RenderMode = 'panorama'
  private modelIsPast = false
  private loadToken = 0
  private labels: LabelEntry[] = []
  private targets: Target[] = []
  private navRings: THREE.Mesh[] = []

  // Estado de cámara/controles
  private yaw = 0
  private pitch = 0
  private lookVel = new THREE.Vector2()
  private move = new THREE.Vector2()
  private keys = new Set<string>()
  private pointers = new Map<number, { x: number; y: number }>()
  private tap = { x: 0, y: 0, t: 0, moved: false, multi: false }
  private pinch = { dist: 0, fov: 70 }
  private lastMoveT = 0
  private walkRadius = 2

  // Giroscopio
  private gyroEnabled = false
  private gyroQ = new THREE.Quaternion()
  private gyroAlign: THREE.Quaternion | null = null
  private gyroHasData = false
  private screenOrient = 0

  // Pasado
  private pastTarget = 0
  private pastValue = 0
  private candle = 0
  private time = 0

  // Inmersivo
  private immersive: 'none' | 'xr' | 'cardboard' = 'none'
  private gaze = { target: null as Target | null, t: 0 }

  private resizeObs: ResizeObserver
  private disposed = false
  private dirty = true
  private wasActive = false
  private viewW = 1
  private viewH = 1
  private readonly isTouch: boolean
  private readonly isLowMem: boolean
  private readonly maxDpr: number
  private readonly maxAnisotropy: number
  private readonly maxCachedTextures: number
  private readonly maxTextureDimension: number
  private preloadEnabled = false
  private userZoomed = false
  private xrLines: THREE.Line[] = []
  private tmpV = new THREE.Vector3()
  private tmpV2 = new THREE.Vector3()
  private tmpEuler = new THREE.Euler(0, 0, 0, 'YXZ')
  private tmpQ = new THREE.Quaternion()
  private tmpQ2 = new THREE.Quaternion()
  private tmpMat4 = new THREE.Matrix4()
  private tmpNdc = new THREE.Vector2()

  constructor(
    private container: HTMLElement,
    private labelLayer: HTMLElement,
    private events: EngineEvents,
  ) {
    const coarse = typeof window.matchMedia === 'function' && window.matchMedia('(pointer: coarse)').matches
    const touch = coarse || navigator.maxTouchPoints > 0
    const devMem = (navigator as Navigator & { deviceMemory?: number }).deviceMemory
    this.isTouch = touch
    this.isLowMem = touch || (typeof devMem === 'number' && devMem <= 4)
    this.maxDpr = touch ? 1.5 : 2
    this.maxAnisotropy = touch ? 4 : 8
    this.maxCachedTextures = this.isLowMem ? 2 : 3
    this.renderer = new THREE.WebGLRenderer({ antialias: !this.isLowMem, alpha: false, powerPreference: 'high-performance' })
    this.maxTextureDimension = Math.min(this.isLowMem ? 2048 : 4096, this.renderer.capabilities.maxTextureSize)
    this.applyPixelRatio()
    this.renderer.outputColorSpace = THREE.SRGBColorSpace
    this.renderer.xr.enabled = true
    this.renderer.setClearColor(0x140b08)
    const canvas = this.renderer.domElement
    canvas.addEventListener('webglcontextlost', this.onContextLost, false)
    canvas.addEventListener('webglcontextrestored', this.onContextRestored, false)
    canvas.style.display = 'block'
    canvas.style.width = '100%'
    canvas.style.height = '100%'
    canvas.style.touchAction = 'none'
    canvas.style.transition = 'filter 700ms ease'
    container.appendChild(canvas)

    this.camera = new THREE.PerspectiveCamera(72, 1, 0.05, 200)
    this.camera.rotation.order = 'YXZ'
    this.rig.add(this.camera)
    this.scene.add(this.rig)
    this.scene.add(this.markers)
    this.scene.background = new THREE.Color(0x140b08)

    // Luces para modelos .glb (no afectan a los materiales fotográficos).
    this.scene.add(new THREE.HemisphereLight(0xfff1dc, 0x3a2418, 1.4))
    const sun = new THREE.DirectionalLight(0xffe2b8, 1.6)
    sun.position.set(4, 8, 3)
    this.scene.add(sun)

    this.stereo = new StereoEffect(this.renderer)
    this.dust = this.createDust()
    this.scene.add(this.dust)
    const ret = this.createReticle()
    this.reticle = ret.group
    this.reticleFill = ret.fill
    this.camera.add(this.reticle)

    this.bindInput()
    this.bindXR()

    this.resizeObs = new ResizeObserver(() => this.resize())
    this.resizeObs.observe(container)
    this.resize()
    this.renderer.setAnimationLoop(() => this.tick())
  }

  /** Reescala el render solo cuando hay cambios o interacción (render bajo demanda). */
  private invalidate() {
    this.dirty = true
  }

  /** Tope de DPR adaptativo: 1 en gafas/XR, 1.5 en táctil/móvil y 2 en escritorio. */
  private applyPixelRatio() {
    const cap = this.immersive === 'none' ? this.maxDpr : 1
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, cap))
  }

  /* ------------------------------ Carga de salas ----------------------------- */

  /** URL final de mayor calidad según dispositivo/GPU (assets ya dimensionados a <=4096 escritorio / <=2048 móvil). */
  private imageUrlFor(space: MotoMendezSpace): string {
    const useMobile = this.isLowMem || this.renderer.capabilities.maxTextureSize < 8192
    return useMobile && space.imageMobile ? space.imageMobile : space.image
  }

  /** URL liviana para pintar de inmediato (carga progresiva) y precargar vecinos. */
  private previewUrlFor(space: MotoMendezSpace): string {
    return space.imageMobile ?? space.image
  }

  /** Ajusta wrapping/repetición de una textura panorámica según el tipo de sala. */
  private configurePanoTexture(texture: THREE.Texture, space: MotoMendezSpace) {
    const pano = space.panorama
    const repeat = pano.equirectangular === true || (pano.cylindrical === true && pano.hfov >= 359.5)
    const wrapS = repeat ? THREE.RepeatWrapping : THREE.ClampToEdgeWrapping
    if (texture.wrapS !== wrapS || texture.wrapT !== THREE.ClampToEdgeWrapping) {
      texture.wrapS = wrapS
      texture.wrapT = THREE.ClampToEdgeWrapping
      texture.needsUpdate = true
    }
  }

  /** Habilita la precarga de salas vecinas (llamar recién cuando el usuario entra al recorrido). */
  setPreloadEnabled(enabled: boolean) {
    const was = this.preloadEnabled
    this.preloadEnabled = enabled
    if (enabled && !was && this.space) this.preloadNeighbors(this.space)
  }

  /** Carga un ambiente. Pinta primero la variante móvil y luego la sustituye por la de alta calidad. */
  async loadSpace(space: MotoMendezSpace, past: boolean): Promise<RenderMode> {
    const token = ++this.loadToken
    this.space = space
    this.pastTarget = past ? 1 : 0
    this.candle = space.past.lighting === 'candle' ? 1 : 0
    this.closeInfoPanel()

    const finalUrl = this.imageUrlFor(space)
    const previewUrl = this.previewUrlFor(space)
    const texture = await this.loadTexture(previewUrl)
    if (token !== this.loadToken || this.disposed) return this.mode

    this.clearSpace()
    this.sceneUrls.add(previewUrl)
    this.configurePanoTexture(texture, space)
    this.modelIsPast = false
    const group = new THREE.Group()
    this.spaceGroup = group
    this.scene.add(group)

    const panoGroup = new THREE.Group()
    panoGroup.name = 'panorama'

    if (space.panorama.equirectangular) {
      // Panorámica 360° completa: una sola esfera, sin backdrop difuminado.
      this.surface = null
      this.cylinder = null
      const sphereMat = createGradeMaterial(texture, 0, THREE.DoubleSide)
      const segW = this.isTouch ? 36 : 48
      const segH = this.isTouch ? 18 : 24
      const sphere = new THREE.Mesh(new THREE.SphereGeometry(60, segW, segH), sphereMat)
      sphere.name = 'photo360'
      sphere.scale.x = -1
      sphere.rotation.y = -Math.PI / 2
      panoGroup.add(sphere)
      group.add(panoGroup)
      this.gradeMaterials = [sphereMat]
    } else if (space.panorama.cylindrical) {
      // Panorámica cilíndrica real (parcial o 360° horizontal cerrada): llena el visor sin bordes borrosos.
      const img = texture.image as ImageBitmap | HTMLImageElement
      const aspect = img.width / img.height
      this.surface = null
      this.cylinder = new CylindricalSurface(space.panorama, aspect, 20)
      const cylMat = createGradeMaterial(texture, 0, THREE.FrontSide)
      const segU = this.isTouch ? 72 : 120
      const cyl = new THREE.Mesh(this.cylinder.buildGeometry(segU, 8), cylMat)
      cyl.name = 'cylinder360'
      cyl.renderOrder = 1
      if (this.cylinder.isLoop) {
        // 360° cerrado: el cilindro cubre todo el horizonte; la esfera de fondo es redundante.
        panoGroup.add(cyl)
        group.add(panoGroup)
        this.gradeMaterials = [cylMat]
      } else {
        const backdropTex = this.getBackdrop(previewUrl, img, space.panorama.hfov)
        const backMat = createGradeMaterial(backdropTex, 0, THREE.DoubleSide)
        const backdrop = new THREE.Mesh(new THREE.SphereGeometry(60, this.isTouch ? 32 : 48, this.isTouch ? 16 : 24), backMat)
        backdrop.name = 'backdrop'
        backdrop.scale.x = -1
        backdrop.rotation.y = -Math.PI / 2
        panoGroup.add(backdrop, cyl)
        group.add(panoGroup)
        this.gradeMaterials = [cylMat, backMat]
      }
    } else {
      // --- Entorno fotográfico de respaldo (foto parcial + fondo 360° difuminado) ---
      const img = texture.image as ImageBitmap | HTMLImageElement
      const aspect = img.width / img.height
      this.cylinder = null
      this.surface = new PhotoSurface(space.panorama, aspect)
      const photoMat = createGradeMaterial(texture, 0.07)
      const seg = this.isTouch ? 64 : 96
      const photo = new THREE.Mesh(this.surface.buildGeometry(seg, seg), photoMat)
      photo.name = 'photo'
      photo.renderOrder = 1
      const backdropTex = this.getBackdrop(previewUrl, img, space.panorama.hfov)
      const backMat = createGradeMaterial(backdropTex, 0, THREE.DoubleSide)
      const backdrop = new THREE.Mesh(new THREE.SphereGeometry(60, this.isTouch ? 32 : 48, this.isTouch ? 16 : 24), backMat)
      backdrop.name = 'backdrop'
      backdrop.scale.x = -1
      backdrop.rotation.y = -Math.PI / 2
      panoGroup.add(backdrop, photo)
      group.add(panoGroup)
      this.gradeMaterials = [photoMat, backMat]
    }

    this.walkRadius = space.walkRadius ?? 2
    this.resetView(space)
    // MIO
    void this.ensureGuide()
    this.buildHotspots(space)
    this.setMode('panorama')

    // Carga progresiva: en escritorio con GPU suficiente, sustituir la vista previa por la resolución completa.
    if (finalUrl !== previewUrl) void this.upgradePanoTexture(space, finalUrl, previewUrl, token)

    // --- Modelo 3D (Gaussian Splat / GLB) si está disponible ---
    void this.tryUpgradeToModel(space, past, token, panoGroup)
    this.preloadNeighbors(space)
    this.invalidate()
    return this.mode
  }

  /** Sustituye la textura de vista previa por la de alta calidad sin reconstruir la escena. */
  private async upgradePanoTexture(space: MotoMendezSpace, finalUrl: string, previewUrl: string, token: number) {
    try {
      const texture = await this.loadTexture(finalUrl)
      if (token !== this.loadToken || this.disposed || this.space !== space) return
      const mainMat = this.gradeMaterials[0]
      if (!mainMat) return
      this.configurePanoTexture(texture, space)
      mainMat.uniforms.map.value = texture
      this.sceneUrls.delete(previewUrl)
      this.sceneUrls.add(finalUrl)
      // La vista previa ya no está en pantalla: liberar su textura GPU (el backdrop de 256px se conserva).
      if (!this.sceneUrls.has(previewUrl)) this.dropTexture(previewUrl)
      this.evictOldTextures()
      this.invalidate()
    } catch (err) {
      if (import.meta.env.DEV) console.warn(`[MotoMendezVR] No se pudo cargar la textura en alta calidad ${finalUrl}; se mantiene la vista previa.`, err)
    }
  }

  private async tryUpgradeToModel(space: MotoMendezSpace, past: boolean, token: number, panoGroup: THREE.Group) {
    const candidates: ModelSource[] = past ? [...space.models.past, ...space.models.present] : space.models.present
    if (candidates.length === 0) return
    for (const src of candidates) {
      if (token !== this.loadToken) return
      if (!(await this.exists(src.url))) continue
      try {
        const obj = await this.loadModel(src)
        if (token !== this.loadToken || !this.spaceGroup) {
          disposeObject(obj)
          return
        }
        const tr = space.modelTransform
        if (tr?.position) obj.position.set(...tr.position)
        if (tr?.scale) obj.scale.setScalar(tr.scale)
        if (src.format !== 'glb' && tr?.rotation) obj.rotation.set(...tr.rotation)
        obj.name = 'model'
        this.modelIsPast = space.models.past.includes(src)
        this.spaceGroup.add(obj)
        panoGroup.visible = false
        this.walkRadius = Math.max(this.walkRadius, 4)
        this.setMode(src.format === 'glb' ? 'glb' : 'splat')
        this.buildHotspots(space)
        return
      } catch (err) {
        if (import.meta.env.DEV) console.warn(`[MotoMendezVR] No se pudo cargar ${src.url}, se usa la foto inmersiva.`, err)
      }
    }
  }

  private async loadModel(src: ModelSource): Promise<THREE.Object3D> {
    if (src.format === 'glb') {
      const { GLTFLoader } = await import('three/examples/jsm/loaders/GLTFLoader.js')
      const gltf = await new GLTFLoader().loadAsync(src.url)
      return gltf.scene
    }
    const spark = await import('@sparkjsdev/spark')
    if (!this.sparkRenderer) {
      this.sparkRenderer = new spark.SparkRenderer({ renderer: this.renderer })
      this.scene.add(this.sparkRenderer)
    }
    const atlasKey = import.meta.env.VITE_ATLAS_API_KEY?.trim()
    const isAtlasRemote = src.url.startsWith('https://') && /atlas/i.test(src.url)
    const mesh = new spark.SplatMesh({
      url: src.url,
      ...(atlasKey && isAtlasRemote ? { requestHeader: { Authorization: `Bearer ${atlasKey}` } } : {}),
    })
    await mesh.initialized
    return mesh
  }

  /** Comprueba si un archivo existe de verdad (evita el fallback SPA que devuelve index.html). */
  private exists(url: string): Promise<boolean> {
    let p = this.existsCache.get(url)
    if (!p) {
      p = fetch(url, { method: 'HEAD', cache: 'no-cache' })
        .then((r) => r.ok && !(r.headers.get('content-type') ?? '').includes('text/html'))
        .catch(() => false)
      this.existsCache.set(url, p)
    }
    return p
  }

  private loadTexture(url: string): Promise<THREE.Texture> {
    let p = this.textureCache.get(url)
    if (p) {
      // Actualizar orden LRU.
      this.textureCache.delete(url)
      this.textureCache.set(url, p)
      return p
    }
    p = this.loadImage(url).then((source) => {
      const t = new THREE.Texture(source)
      t.colorSpace = THREE.SRGBColorSpace
      t.anisotropy = Math.min(this.maxAnisotropy, this.renderer.capabilities.getMaxAnisotropy())
      t.generateMipmaps = true
      t.minFilter = THREE.LinearMipmapLinearFilter
      t.needsUpdate = true
      return t
    })
    p.catch(() => this.textureCache.delete(url))
    this.textureCache.set(url, p)
    this.evictOldTextures()
    return p
  }

  /** Libera textura GPU y su bitmap (si lo hay). */
  private releaseTexture(t: THREE.Texture) {
    const src = t.image as unknown
    t.dispose()
    if (typeof ImageBitmap !== 'undefined' && src instanceof ImageBitmap) {
      try {
        src.close()
      } catch {
        /* ya cerrado */
      }
    }
  }

  /** Elimina una URL concreta del caché (p. ej. vista previa ya sustituida). */
  private dropTexture(url: string) {
    const p = this.textureCache.get(url)
    if (!p) return
    this.textureCache.delete(url)
    void p.then((t) => this.releaseTexture(t)).catch(() => undefined)
  }

  /** Libera texturas más antiguas para no saturar VRAM en celulares (nunca las de la escena actual). */
  private evictOldTextures() {
    for (const [url, promise] of this.textureCache) {
      if (this.textureCache.size <= this.maxCachedTextures) break
      if (this.sceneUrls.has(url)) continue
      this.textureCache.delete(url)
      void promise.then((t) => this.releaseTexture(t)).catch(() => undefined)
      const bd = this.backdropCache.get(url)
      if (bd) {
        bd.dispose()
        this.backdropCache.delete(url)
      }
    }
  }

  /** Carga y decodifica la imagen fuera del hilo principal y la limita al tamaño de textura del dispositivo. */
  private async loadImage(url: string): Promise<ImageBitmap | HTMLImageElement> {
    if (typeof createImageBitmap === 'function') {
      try {
        const res = await fetch(url)
        if (!res.ok) throw new Error(`No se pudo cargar la imagen: ${url}`)
        const blob = await res.blob()
        // Three ignora texture.flipY con ImageBitmap: el volteo vertical se aplica al crearlo.
        let bitmap = await createImageBitmap(blob, { imageOrientation: 'flipY', premultiplyAlpha: 'none' })
        const maxSide = Math.max(bitmap.width, bitmap.height)
        if (maxSide > this.maxTextureDimension) {
          const scale = this.maxTextureDimension / maxSide
          const resized = await createImageBitmap(bitmap, {
            resizeWidth: Math.max(1, Math.round(bitmap.width * scale)),
            resizeHeight: Math.max(1, Math.round(bitmap.height * scale)),
            resizeQuality: 'high',
          })
          bitmap.close()
          bitmap = resized
        }
        return bitmap
      } catch (err) {
        if (import.meta.env.DEV) console.warn(`[MotoMendezVR] createImageBitmap falló para ${url}; usando Image().`, err)
      }
    }
    return new Promise<HTMLImageElement>((resolve, reject) => {
      const img = new Image()
      img.decoding = 'async'
      img.onerror = () => reject(new Error(`No se pudo cargar la imagen: ${url}`))
      img.onload = () => {
        if (typeof img.decode === 'function') img.decode().then(() => resolve(img), () => resolve(img))
        else resolve(img)
      }
      img.src = url
    })
  }

  private getBackdrop(url: string, img: ImageBitmap | HTMLImageElement, hfov: number) {
    let t = this.backdropCache.get(url)
    if (!t) {
      t = createBackdropTexture(img, hfov)
      this.backdropCache.set(url, t)
    }
    return t
  }

  private preloadNeighbors(space: MotoMendezSpace) {
    // Solo precarga una vez iniciado el recorrido; se omite en ahorro de datos o redes lentas.
    if (!this.preloadEnabled) return
    const conn = (navigator as Navigator & { connection?: { saveData?: boolean; effectiveType?: string } }).connection
    if (conn?.saveData || (conn?.effectiveType && /(^|-)[23]g$/.test(conn.effectiveType))) return
    const limit = this.isLowMem ? 1 : 2
    const targets = space.nav.slice(0, limit)
    const run = () => {
      if (this.disposed || this.space !== space) return
      targets.forEach((n) => {
        // Precargar solo la variante liviana: al entrar se pinta al instante y luego llega la de alta calidad.
        const url = this.imageFor(n.target)
        if (url && !this.textureCache.has(url)) this.loadTexture(url).catch(() => undefined)
      })
    }
    if ('requestIdleCallback' in window) window.requestIdleCallback(run, { timeout: 2500 })
    else setTimeout(run, 900)
  }

  private neighborImages = new Map<SpaceId, string>()
  /** Registro de imágenes livianas de salas para la precarga (lo llena el componente). */
  registerSpaces(spaces: MotoMendezSpace[]) {
    spaces.forEach((s) => this.neighborImages.set(s.id, this.previewUrlFor(s)))
  }
  private imageFor(id: SpaceId) {
    return this.neighborImages.get(id) ?? ''
  }

  private clearSpace() {
    this.clearHotspots()
    this.surface = null
    this.cylinder = null
    this.sceneUrls.clear()
    if (this.spaceGroup) {
      this.scene.remove(this.spaceGroup)
      disposeObject(this.spaceGroup, true)
      this.spaceGroup = null
    }
    this.gradeMaterials = []
  }

  private setMode(mode: RenderMode) {
    this.mode = mode
    this.applyCanvasGrade()
    this.events.onRenderMode(mode)
  }

  /** FOV máximo que mantiene la panorámica cilíndrica cubriendo el 100% del visor. */
  private maxFovForSpace(): number {
    if (!this.cylinder) return 92
    const aspect = this.viewW / Math.max(1, this.viewH)
    const maxV = ((this.cylinder.halfVfov * 2) / DEG) * 0.9
    if (this.cylinder.isLoop || this.cylinder.hfov >= 165 * DEG) return clamp(maxV, 26, 64)
    const maxH = (2 * Math.atan(Math.tan(this.cylinder.hfov * 0.48) / Math.max(0.35, aspect))) / DEG
    return clamp(Math.min(maxV, maxH), 26, 64)
  }

  /** FOV base responsivo: ajusta a la altura de la cilíndrica o amplía ligeramente en móviles verticales. */
  private baseFov() {
    if (this.cylinder) return this.maxFovForSpace()
    const aspect = this.viewW / Math.max(1, this.viewH)
    return aspect < 1 ? clamp(72 + (1 - aspect) * 24, 72, 86) : 72
  }

  /** Mantiene la cámara dentro de los límites nítidos de una panorámica cilíndrica. */
  private clampCameraBounds() {
    if (!this.cylinder || this.gyroEnabled || this.immersive !== 'none') return
    const halfCamV = (this.camera.fov * 0.5) * DEG
    const maxPitch = Math.max(0, this.cylinder.halfVfov * 0.96 - halfCamV)
    const clampedPitch = clamp(this.pitch, -maxPitch, maxPitch)
    if (clampedPitch !== this.pitch) {
      this.pitch = clampedPitch
      this.lookVel.y = 0
    }
    if (!this.cylinder.isLoop) {
      const halfCamH = Math.atan(Math.tan(halfCamV) * this.camera.aspect)
      const maxYaw = Math.max(0, this.cylinder.hfov * 0.5 - halfCamH)
      const clampedYaw = clamp(this.yaw, -maxYaw, maxYaw)
      if (clampedYaw !== this.yaw) {
        this.yaw = clampedYaw
        this.lookVel.x = 0
      }
    }
  }
    /** Carga la guía 3D una sola vez y la conserva al cambiar de sala. */
  private async ensureGuide() {
    if (this.disposed) return

    if (this.guideGroup) {
      this.positionGuide()
      return
    }

    if (this.guideLoadPromise) {
      await this.guideLoadPromise
      this.positionGuide()
      return
    }

    this.guideLoadPromise = (async () => {
      const { GLTFLoader } = await import('three/examples/jsm/loaders/GLTFLoader.js')
      const gltf = await new GLTFLoader().loadAsync('/models/guia_huella_chapaca.glb')

      if (this.disposed) {
        disposeObject(gltf.scene)
        return
      }

      const model = gltf.scene
      model.name = 'female-tour-guide'

      const bounds = new THREE.Box3().setFromObject(model)
      const size = bounds.getSize(new THREE.Vector3())

      if (size.y > 0) {
        model.scale.multiplyScalar(1.65 / size.y)
      }

      model.updateMatrixWorld(true)

      const adjustedBounds = new THREE.Box3().setFromObject(model)
      model.position.y -= adjustedBounds.min.y

      const group = new THREE.Group()
      group.name = 'huella-chapaca-guide'
      group.add(model)

      this.scene.add(group)
      this.guideGroup = group

      if (gltf.animations.length > 0) {
        this.guideMixer = new THREE.AnimationMixer(model)
        for (const clip of gltf.animations) {
          const key = clip.name.trim().toLowerCase()
          this.guideActions.set(key, this.guideMixer.clipAction(clip))
        }
        const findAction = (...names: string[]) => {
          for (const name of names) {
            const exact = this.guideActions.get(name)
            if (exact) return exact
            const partial = [...this.guideActions.entries()].find(([key]) => key.includes(name))?.[1]
            if (partial) return partial
          }
          return null
        }
        this.guideIdleAction = findAction('idle', 'stand', 'breath')
        this.guideTalkAction = findAction('talk', 'talking', 'speak', 'speaking')
        this.guideWaveAction = findAction('wave', 'greet', 'hello')

        // Idle es el estado base: nunca iniciar automáticamente la primera animación del GLB.
        if (this.guideIdleAction) {
          this.guideIdleAction.reset().setLoop(THREE.LoopRepeat, Infinity).fadeIn(0.2).play()
        } else {
          const fallback = gltf.animations.find((clip) => /idle|stand|breath/i.test(clip.name))
          if (fallback) this.guideMixer.clipAction(fallback).play()
        }

        this.guideMixer.addEventListener('finished', (event) => {
          if (event.action === this.guideWaveAction && !this.guideIsTalking && this.guideIdleAction) {
            this.guideIdleAction.reset().fadeIn(0.2).play()
          }
        })
        if (this.guideGreetingPending) this.playGuideGreeting()
        if (this.guideIsTalking) this.setGuideNarrating(true)
      }

      this.positionGuide()
      this.invalidate()
    })().catch((error) => {
      console.error('[Huella Chapaca] No se pudo cargar la guía 3D:', error)
    }).finally(() => {
      this.guideLoadPromise = null
    })

    await this.guideLoadPromise
  }
  /** Cambia entre Idle y Talk según el estado real de la narración. */
  setGuideNarrating(playing: boolean) {
    this.guideIsTalking = playing
    if (!this.guideMixer) return

    if (playing && this.guideTalkAction) {
      this.guideWaveAction?.fadeOut(0.15)
      this.guideIdleAction?.fadeOut(0.15)
      this.guideTalkAction.reset().setLoop(THREE.LoopRepeat, Infinity).fadeIn(0.15).play()
    } else {
      this.guideTalkAction?.fadeOut(0.2)
      if (this.guideIdleAction) {
        this.guideIdleAction.reset().setLoop(THREE.LoopRepeat, Infinity).fadeIn(0.2).play()
      }
    }
    this.invalidate()
  }

  /** Saluda una vez al iniciar la visita y luego vuelve a Idle. */
  playGuideGreeting() {
    if (!this.guideMixer) {
      this.guideGreetingPending = true
      return
    }
    this.guideGreetingPending = false
    if (this.guideIsTalking || !this.guideWaveAction) return
    this.guideIdleAction?.fadeOut(0.15)
    this.guideWaveAction.reset().setLoop(THREE.LoopOnce, 1)
    this.guideWaveAction.clampWhenFinished = true
    this.guideWaveAction.fadeIn(0.15).play()
    this.invalidate()
  }

  // MIO
  // Coloca la guía a la izquierda y orienta su rostro hacia el visitante.
  private positionGuide() {
    if (!this.guideGroup) return

    const distance = 2.8
    const sideOffset = 1.7

    // Posición delante del visitante
    const frontX = -Math.sin(this.yaw) * distance
    const frontZ = -Math.cos(this.yaw) * distance

    // Desplazamiento hacia la izquierda de la pantalla
    const sideX = -Math.cos(this.yaw) * sideOffset
    const sideZ = Math.sin(this.yaw) * sideOffset

    this.guideGroup.position.set(
      this.rig.position.x + frontX + sideX,
      -1.6,
      this.rig.position.z + frontZ + sideZ,
    )

    // Calcular la dirección exacta hacia el visitante
    const dx = this.rig.position.x - this.guideGroup.position.x
    const dz = this.rig.position.z - this.guideGroup.position.z

    this.guideGroup.rotation.y = Math.atan2(dx, dz)

    // Tamaño de la guía
    this.guideGroup.scale.setScalar(0.9)

    this.invalidate()
  }


  private resetView(space: MotoMendezSpace) {
    this.yaw = -(space.panorama.initialYaw ?? 0) * DEG
    this.pitch = (space.panorama.initialPitch ?? 0) * DEG
    this.userZoomed = false
    this.camera.fov = this.baseFov()
    this.camera.updateProjectionMatrix()
    this.clampCameraBounds()
    this.rig.position.set(0, this.immersive === 'xr' ? -EYE_HEIGHT : 0, 0)
    this.lookVel.set(0, 0)
    this.gyroAlign = null
  }

  /* -------------------------------- Hotspots -------------------------------- */

  private hotspotWorld(h: InfoHotspot): THREE.Vector3 {
    if (this.mode !== 'panorama' && h.position3d) return new THREE.Vector3(...h.position3d)
    if (this.cylinder) return this.cylinder.point(h.at.u, h.at.v, 0.94)
    if (this.surface) return this.surface.point(h.at.u, h.at.v, 0.94)
    // Proyección esférica exacta para panorámicas equirectangulares 360° (u: 0..1 → 360°, v: 0..1 → 180°).
    const theta = (h.at.u - 0.5) * Math.PI * 2
    const phi = (0.5 - h.at.v) * Math.PI
    const r = 5.5
    return new THREE.Vector3(Math.sin(theta) * Math.cos(phi) * r, Math.sin(phi) * r, -Math.cos(theta) * Math.cos(phi) * r)
  }

  private navWorld(n: NavHotspot): THREE.Vector3 {
    if (this.mode !== 'panorama' && n.position3d) return new THREE.Vector3(...n.position3d)
    const theta = this.space?.panorama.equirectangular
      ? (n.u - 0.5) * Math.PI * 2
      : (n.u - 0.5) * ((this.space?.panorama.hfov ?? 90) * DEG)
    const d = n.distance ?? 3
    return new THREE.Vector3(Math.sin(theta) * d, -EYE_HEIGHT + 0.03, -Math.cos(theta) * d)
  }

  private buildHotspots(space: MotoMendezSpace) {
    this.clearHotspots()
    const ringGeo = new THREE.RingGeometry(0.26, 0.34, 48)
    const discGeo = new THREE.CircleGeometry(0.22, 40)

    for (const n of space.nav) {
      const pos = this.navWorld(n)
      const ringMat = new THREE.MeshBasicMaterial({ color: 0xe2bd73, transparent: true, opacity: 0.95, depthWrite: false, side: THREE.DoubleSide })
      const ring = new THREE.Mesh(ringGeo, ringMat)
      ring.rotation.x = -Math.PI / 2
      ring.position.copy(pos)
      ring.renderOrder = 5
      const disc = new THREE.Mesh(
        discGeo,
        new THREE.MeshBasicMaterial({ color: 0x6b1e2e, transparent: true, opacity: 0.45, depthWrite: false, side: THREE.DoubleSide }),
      )
      disc.position.z = -0.001
      ring.add(disc)
      this.markers.add(ring)
      this.navRings.push(ring)
      const activate = () => this.events.onNavigate(n.target)
      this.targets.push({ object: ring, activate })

      const sprite = this.makeSprite('nav', pos.clone().add(new THREE.Vector3(0, 0.55, 0)), 0.32)
      this.targets.push({ object: sprite, activate })

      const labelPos = pos.clone().add(new THREE.Vector3(0, 0.35, 0))
      this.addLabel(
        `<span class="mm-nav-dot">${iconSvg('arrow', 14)}</span><span class="mm-label">${escapeHtml(n.label)}</span>`,
        'mm-hotspot mm-hotspot--nav',
        labelPos,
        activate,
        `Ir a ${n.label}`,
      )
    }

    for (const h of space.hotspots) {
      const pos = this.hotspotWorld(h)
      const activate = () => this.activateInfo(h)
      const sprite = this.makeSprite('info', pos, 0.045 * pos.length())
      this.targets.push({ object: sprite, activate })
      this.addLabel(
        `<span class="mm-pulse"></span><span class="mm-dot">${iconSvg(h.icon, 16)}</span><span class="mm-label">${escapeHtml(h.title)}</span>`,
        'mm-hotspot mm-hotspot--info',
        pos,
        activate,
        h.title,
      )
    }
    this.updateMarkerVisibility()
    this.invalidate()
  }

  private makeSprite(kind: 'info' | 'nav', pos: THREE.Vector3, scale: number) {
    const sprite = new THREE.Sprite(
      new THREE.SpriteMaterial({ map: this.markerTextures[kind], transparent: true, depthTest: false, depthWrite: false }),
    )
    sprite.position.copy(pos)
    sprite.scale.setScalar(scale)
    sprite.renderOrder = 10
    sprite.userData.immersiveOnly = true
    this.markers.add(sprite)
    return sprite
  }

  private addLabel(html: string, className: string, world: THREE.Vector3, onClick: () => void, aria: string) {
    const el = document.createElement('button')
    el.type = 'button'
    el.className = className
    el.innerHTML = html
    el.setAttribute('aria-label', aria)
    el.addEventListener('click', (e) => {
      e.stopPropagation()
      onClick()
    })
    el.addEventListener('pointerdown', (e) => e.stopPropagation())
    this.labelLayer.appendChild(el)
    this.labels.push({ el, world })
  }

  private clearHotspots() {
    this.labels.forEach((l) => l.el.remove())
    this.labels = []
    this.targets = []
    this.navRings = []
    for (const child of [...this.markers.children]) {
      this.markers.remove(child)
      child.traverse((o) => {
        const m = o as THREE.Mesh
        m.geometry?.dispose()
        const mat = m.material as THREE.Material | undefined
        mat?.dispose()
      })
    }
  }

  private activateInfo(h: InfoHotspot) {
    if (this.immersive === 'xr') this.showInfoPanel(h)
    else this.events.onHotspot(h)
  }

  /** Panel informativo 3D para visores WebXR (donde el DOM no es visible). */
  private showInfoPanel(h: InfoHotspot) {
    this.closeInfoPanel()
    const c = document.createElement('canvas')
    c.width = 1024
    c.height = 600
    const ctx = c.getContext('2d')!
    ctx.fillStyle = 'rgba(28, 15, 11, 0.94)'
    ctx.beginPath()
    ctx.roundRect(8, 8, 1008, 584, 36)
    ctx.fill()
    ctx.strokeStyle = '#e2bd73'
    ctx.lineWidth = 4
    ctx.stroke()
    ctx.fillStyle = '#e2bd73'
    ctx.font = '600 30px system-ui, sans-serif'
    ctx.fillText(h.date.toUpperCase(), 56, 84)
    ctx.fillStyle = '#f3e6cf'
    ctx.font = '700 52px Georgia, serif'
    wrapText(ctx, h.title, 900)
      .slice(0, 2)
      .forEach((l, i) => ctx.fillText(l, 56, 150 + i * 60))
    ctx.font = '32px system-ui, sans-serif'
    ctx.fillStyle = 'rgba(243, 230, 207, 0.88)'
    wrapText(ctx, h.description, 910)
      .slice(0, 8)
      .forEach((l, i) => ctx.fillText(l, 56, 270 + i * 42))
    const tex = new THREE.CanvasTexture(c)
    tex.colorSpace = THREE.SRGBColorSpace
    const panel = new THREE.Mesh(
      new THREE.PlaneGeometry(1.6, 0.94),
      new THREE.MeshBasicMaterial({ map: tex, transparent: true, depthTest: false }),
    )
    panel.renderOrder = 20
    const cam = this.renderer.xr.isPresenting ? this.renderer.xr.getCamera() : this.camera
    cam.getWorldPosition(this.tmpV)
    cam.getWorldDirection(this.tmpV2)
    this.tmpV2.y = 0
    this.tmpV2.normalize()
    panel.position.copy(this.tmpV).addScaledVector(this.tmpV2, 1.8)
    panel.lookAt(this.tmpV)
    this.scene.add(panel)
    this.infoPanel = panel
    this.targets.push({ object: panel, activate: () => this.closeInfoPanel() })
    this.invalidate()
  }

  private closeInfoPanel() {
    if (!this.infoPanel) return
    const p = this.infoPanel
    this.targets = this.targets.filter((t) => t.object !== p)
    this.scene.remove(p)
    disposeObject(p)
    this.infoPanel = null
    this.invalidate()
  }

  private updateMarkerVisibility() {
    const immersive = this.immersive !== 'none'
    this.markers.traverse((o) => {
      if (o.userData.immersiveOnly) o.visible = immersive
    })
    this.labelLayer.style.display = immersive ? 'none' : ''
    this.reticle.visible = immersive
    this.invalidate()
  }

  /* ------------------------------ Modo pasado ------------------------------- */

  setPast(past: boolean) {
    const changed = (past ? 1 : 0) !== this.pastTarget
    this.pastTarget = past ? 1 : 0
    this.applyCanvasGrade()
    this.invalidate()
    // Si hay una recreación 3D específica de 1820, se intenta cargar.
    if (changed && this.space) {
      const space = this.space
      if (!past) {
        if (this.modelIsPast) void this.loadSpace(space, false)
        return
      }
      void Promise.all(space.models.past.map((c) => this.exists(c.url))).then((found) => {
        if (found.some(Boolean) && this.space === space && this.pastTarget === 1) void this.loadSpace(space, true)
      })
    }
  }

  /** Para splats/GLB se aplica una corrección de color CSS (los shaders fotográficos usan uPast). */
  private applyCanvasGrade() {
    const canvas = this.renderer.domElement
    canvas.style.filter = this.mode !== 'panorama' && this.pastTarget > 0 ? 'sepia(0.65) saturate(0.85) contrast(1.05) brightness(0.95)' : ''
  }

  /* -------------------------------- Controles ------------------------------- */

  setMove(x: number, y: number) {
    this.move.set(clamp(x, -1, 1), clamp(y, -1, 1))
    this.invalidate()
  }

  zoom(delta: number) {
    this.userZoomed = true
    const minFov = this.cylinder ? 22 : 32
    this.camera.fov = clamp(this.camera.fov + delta, minFov, this.maxFovForSpace())
    this.camera.updateProjectionMatrix()
    this.clampCameraBounds()
    this.invalidate()
  }

  private bindInput() {
    const el = this.renderer.domElement
    el.addEventListener('pointerdown', this.onPointerDown)
    el.addEventListener('pointermove', this.onPointerMove)
    el.addEventListener('pointerup', this.onPointerUp)
    el.addEventListener('pointercancel', this.onPointerUp)
    el.addEventListener('wheel', this.onWheel, { passive: false })
    window.addEventListener('keydown', this.onKey)
    window.addEventListener('keyup', this.onKey)
    window.addEventListener('blur', this.onWindowBlur)
    window.addEventListener('orientationchange', this.onScreenOrientation)
    this.onScreenOrientation()
  }

  private onWindowBlur = () => {
    this.keys.clear()
    this.pointers.clear()
    this.move.set(0, 0)
    this.lookVel.set(0, 0)
  }

  private onPointerDown = (e: PointerEvent) => {
    const el = this.renderer.domElement
    el.setPointerCapture?.(e.pointerId)
    this.pointers.set(e.pointerId, { x: e.clientX, y: e.clientY })
    if (this.pointers.size === 1) {
      this.tap = { x: e.clientX, y: e.clientY, t: performance.now(), moved: false, multi: false }
      this.lookVel.set(0, 0)
    } else if (this.pointers.size === 2) {
      this.tap.multi = true
      this.pinch = { dist: this.pointerDistance(), fov: this.camera.fov }
    }
    this.invalidate()
  }

  private onPointerMove = (e: PointerEvent) => {
    const p = this.pointers.get(e.pointerId)
    if (!p) return
    const dx = e.clientX - p.x
    const dy = e.clientY - p.y
    p.x = e.clientX
    p.y = e.clientY
    if (this.pointers.size === 1) {
      if (Math.hypot(e.clientX - this.tap.x, e.clientY - this.tap.y) > 6) this.tap.moved = true
      const k = this.lookFactor()
      this.yaw += dx * k
      if (!this.gyroEnabled) this.pitch = clamp(this.pitch + dy * k, -85 * DEG, 85 * DEG)
      this.clampCameraBounds()
      const now = performance.now()
      const dt = Math.max(1, now - this.lastMoveT) / 1000
      this.lastMoveT = now
      this.lookVel.set((dx * k) / dt, this.gyroEnabled ? 0 : (dy * k) / dt)
    } else if (this.pointers.size === 2) {
      const d = this.pointerDistance()
      if (this.pinch.dist > 0 && d > 0) {
        this.userZoomed = true
        const minFov = this.cylinder ? 22 : 32
        this.camera.fov = clamp((this.pinch.fov * this.pinch.dist) / d, minFov, this.maxFovForSpace())
        this.camera.updateProjectionMatrix()
        this.clampCameraBounds()
      }
    }
    this.invalidate()
  }

  private onPointerUp = (e: PointerEvent) => {
    if (!this.pointers.has(e.pointerId)) return
    this.pointers.delete(e.pointerId)
    if (this.pointers.size === 0) {
      if (performance.now() - this.lastMoveT > 80) this.lookVel.set(0, 0)
      if (!this.tap.moved && !this.tap.multi && performance.now() - this.tap.t < 450) this.handleTap(e.clientX, e.clientY)
    }
    this.invalidate()
  }

  private onWheel = (e: WheelEvent) => {
    e.preventDefault()
    this.zoom(e.deltaY * 0.03)
  }

  private onKey = (e: KeyboardEvent) => {
    const k = e.key.toLowerCase()
    if (!['w', 'a', 's', 'd', 'arrowup', 'arrowdown', 'arrowleft', 'arrowright'].includes(k)) return
    if ((e.target as HTMLElement | null)?.closest?.('input, textarea')) return
    if (e.type === 'keydown') this.keys.add(k)
    else this.keys.delete(k)
    this.invalidate()
  }

  private onScreenOrientation = () => {
    const angle = screen.orientation?.angle ?? (window as unknown as { orientation?: number }).orientation ?? 0
    this.screenOrient = Number(angle) * DEG
    this.invalidate()
  }

  private pointerDistance() {
    const [a, b] = [...this.pointers.values()]
    return a && b ? Math.hypot(a.x - b.x, a.y - b.y) : 0
  }

  private lookFactor() {
    const h = this.container.clientHeight || 800
    return ((this.camera.fov * DEG) / h) * 1.15
  }

  private handleTap(clientX: number, clientY: number) {
    const rect = this.renderer.domElement.getBoundingClientRect()
    this.tmpNdc.set(((clientX - rect.left) / rect.width) * 2 - 1, -((clientY - rect.top) / rect.height) * 2 + 1)
    this.raycaster.setFromCamera(this.tmpNdc, this.camera)
    const hit = this.raycaster.intersectObjects(this.navRings, true)[0]
    if (hit) {
      const target = this.targets.find((t) => t.object === hit.object || t.object === hit.object.parent)
      target?.activate()
    }
  }

  /* ------------------------------- Giroscopio ------------------------------- */

  /** Debe llamarse dentro de un gesto del usuario (requisito de iOS). */
  async enableGyro(): Promise<boolean> {
    const DOE = (window as unknown as { DeviceOrientationEvent?: { requestPermission?: () => Promise<string> } }).DeviceOrientationEvent
    if (!DOE) return false
    try {
      if (typeof DOE.requestPermission === 'function') {
        const res = await DOE.requestPermission()
        if (res !== 'granted') return false
      }
    } catch {
      return false
    }
    this.gyroHasData = false
    window.addEventListener('deviceorientation', this.onDeviceOrientation)
    this.gyroEnabled = true
    this.gyroAlign = null
    this.invalidate()
    // Si en 1.5 s no llegan datos, el dispositivo no tiene giroscopio.
    await new Promise((r) => setTimeout(r, 1500))
    if (!this.gyroHasData) {
      this.disableGyro()
      return false
    }
    return true
  }

  disableGyro() {
    window.removeEventListener('deviceorientation', this.onDeviceOrientation)
    if (this.gyroEnabled) {
      // Conserva la orientación actual al volver al modo táctil.
      const e = new THREE.Euler().setFromQuaternion(this.camera.quaternion, 'YXZ')
      this.yaw += e.y
      this.pitch = clamp(e.x, -85 * DEG, 85 * DEG)
    }
    this.gyroEnabled = false
    this.camera.quaternion.identity()
    this.invalidate()
  }

  private onDeviceOrientation = (e: DeviceOrientationEvent) => {
    if (e.alpha === null || e.beta === null || e.gamma === null) return
    this.gyroHasData = true
    this.tmpEuler.set(e.beta * DEG, e.alpha * DEG, -e.gamma * DEG, 'YXZ')
    this.tmpQ.setFromEuler(this.tmpEuler)
    this.tmpQ.multiply(GYRO_CAM_Q) // cámara mira por el dorso del teléfono
    this.tmpQ2.setFromAxisAngle(Z_AXIS, -this.screenOrient)
    this.tmpQ.multiply(this.tmpQ2)
    this.gyroQ.copy(this.tmpQ)
    this.invalidate()
  }

  /* --------------------------- WebXR y modo gafas ---------------------------- */

  static async isXRSupported(): Promise<boolean> {
    const xr = (navigator as Navigator & { xr?: { isSessionSupported: (m: string) => Promise<boolean> } }).xr
    if (!xr) return false
    try {
      return await xr.isSessionSupported('immersive-vr')
    } catch {
      return false
    }
  }

  async enterXR(): Promise<boolean> {
    const xr = (navigator as Navigator & { xr?: { requestSession: (m: string, o: object) => Promise<XRSession> } }).xr
    if (!xr) return false
    try {
      const session = await xr.requestSession('immersive-vr', { optionalFeatures: ['local-floor', 'bounded-floor'] })
      const features = (session as XRSession & { enabledFeatures?: string[] }).enabledFeatures
      const floor = !features || features.includes('local-floor')
      this.renderer.xr.setReferenceSpaceType(floor ? 'local-floor' : 'local')
      await this.renderer.xr.setSession(session)
      this.rig.position.y = floor ? -EYE_HEIGHT : 0
      return true
    } catch (err) {
      if (import.meta.env.DEV) console.warn('[MotoMendezVR] WebXR no disponible', err)
      return false
    }
  }

  private bindXR() {
    this.renderer.xr.addEventListener('sessionstart', () => {
      this.setImmersive('xr')
    })
    this.renderer.xr.addEventListener('sessionend', () => {
      this.rig.position.y = 0
      this.closeInfoPanel()
      this.setImmersive('none')
    })
    for (let i = 0; i < 2; i++) {
      const ctrl = this.renderer.xr.getController(i)
      ctrl.addEventListener('select', () => this.onXRSelect(ctrl))
      const line = new THREE.Line(
        new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(0, 0, 0), new THREE.Vector3(0, 0, -4)]),
        new THREE.LineBasicMaterial({ color: 0xe2bd73, transparent: true, opacity: 0.6 }),
      )
      ctrl.add(line)
      this.xrLines.push(line)
      this.rig.add(ctrl)
    }
  }

  private onXRSelect(ctrl: THREE.Object3D) {
    if (this.infoPanel) {
      this.closeInfoPanel()
      return
    }
    this.tmpMat4.extractRotation(ctrl.matrixWorld)
    this.raycaster.ray.origin.setFromMatrixPosition(ctrl.matrixWorld)
    this.raycaster.ray.direction.set(0, 0, -1).applyMatrix4(this.tmpMat4)
    this.raycaster.camera = this.renderer.xr.getCamera()
    this.pickTarget()?.activate()
  }

  /** Modo gafas estéreo (cardboard) para teléfonos sin WebXR: pantalla dividida + giroscopio. */
  async setCardboard(on: boolean): Promise<boolean> {
    if (on) {
      const ok = this.gyroEnabled || (await this.enableGyro())
      if (!ok) return false
      try {
        await document.documentElement.requestFullscreen?.()
        await (screen.orientation as ScreenOrientation & { lock?: (o: string) => Promise<void> }).lock?.('landscape')
      } catch {
        /* opcional */
      }
      this.setImmersive('cardboard')
    } else {
      try {
        if (document.fullscreenElement) await document.exitFullscreen()
        screen.orientation?.unlock?.()
      } catch {
        /* opcional */
      }
      this.setImmersive('none')
    }
    this.resize()
    return true
  }

  private setImmersive(mode: 'none' | 'xr' | 'cardboard') {
    this.immersive = mode
    this.gaze = { target: null, t: 0 }
    this.applyPixelRatio()
    if (mode !== 'xr') this.resize()
    this.updateMarkerVisibility()
    this.invalidate()
    this.events.onImmersiveChange(mode)
  }

  private pickTarget(): Target | null {
    const objs = this.targets.map((t) => t.object).filter((o) => o.visible)
    const hit = this.raycaster.intersectObjects(objs, true)[0]
    if (!hit) return null
    return this.targets.find((t) => t.object === hit.object || t.object === hit.object.parent) ?? null
  }

  private updateGaze(dt: number) {
    if (this.immersive === 'none') return
    const cam = this.renderer.xr.isPresenting ? this.renderer.xr.getCamera() : this.camera
    cam.getWorldPosition(this.raycaster.ray.origin)
    cam.getWorldDirection(this.raycaster.ray.direction)
    this.raycaster.camera = cam
    const target = this.pickTarget()
    if (target && target === this.gaze.target) {
      this.gaze.t += dt
      if (this.gaze.t >= GAZE_DWELL) {
        this.gaze = { target: null, t: -0.8 }
        target.activate()
      }
    } else {
      this.gaze = { target, t: 0 }
    }
    const p = clamp(this.gaze.t / GAZE_DWELL, 0, 1)
    this.reticleFill.scale.setScalar(0.001 + p)
    ;(this.reticle.children[0] as THREE.Mesh<THREE.BufferGeometry, THREE.MeshBasicMaterial>).material.opacity = target ? 1 : 0.55
  }

  /* ---------------------------- Objetos auxiliares --------------------------- */

  private createDust() {
    const N = this.isTouch ? 120 : 240
    const pos = new Float32Array(N * 3)
    for (let i = 0; i < N; i++) {
      pos[i * 3] = (Math.random() - 0.5) * 8
      pos[i * 3 + 1] = (Math.random() - 0.5) * 4
      pos[i * 3 + 2] = (Math.random() - 0.5) * 8
    }
    const g = new THREE.BufferGeometry()
    g.setAttribute('position', new THREE.BufferAttribute(pos, 3))
    const m = new THREE.PointsMaterial({
      color: 0xffd9a0,
      size: 0.022,
      transparent: true,
      opacity: 0,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    })
    const pts = new THREE.Points(g, m)
    pts.frustumCulled = false
    pts.visible = false
    return pts
  }

  private createReticle() {
    const group = new THREE.Group()
    const ring = new THREE.Mesh(
      new THREE.RingGeometry(0.018, 0.026, 32),
      new THREE.MeshBasicMaterial({ color: 0xf3e6cf, transparent: true, opacity: 0.55, depthTest: false }),
    )
    const fill = new THREE.Mesh(
      new THREE.CircleGeometry(0.016, 32),
      new THREE.MeshBasicMaterial({ color: 0xe2bd73, transparent: true, opacity: 0.9, depthTest: false }),
    )
    fill.scale.setScalar(0.001)
    ring.renderOrder = fill.renderOrder = 30
    group.add(ring, fill)
    group.position.z = -1.2
    group.visible = false
    return { group, fill }
  }

  /* --------------------------------- Bucle ---------------------------------- */

  private resize() {
    const w = this.container.clientWidth || window.innerWidth
    const h = this.container.clientHeight || window.innerHeight
    this.viewW = w
    this.viewH = h
    this.camera.aspect = w / h
    if (!this.userZoomed) this.camera.fov = this.baseFov()
    else this.camera.fov = clamp(this.camera.fov, this.cylinder ? 22 : 32, this.maxFovForSpace())
    this.camera.updateProjectionMatrix()
    this.clampCameraBounds()
    this.renderer.setSize(w, h, false)
    this.stereo.setSize(w, h)
    this.invalidate()
  }

  private tick() {
    if (this.disposed) return
    const rawDt = this.clock.getDelta()
    const xr = this.renderer.xr.isPresenting

    const moving =
      this.pointers.size > 0 ||
      this.lookVel.lengthSq() > 1e-6 ||
      Math.abs(this.move.x) + Math.abs(this.move.y) > 0.0004 ||
      this.keys.size > 0
    const pastAnimating = Math.abs(this.pastTarget - this.pastValue) > 0.001
    // En inmersivo (gafas/XR) se mantiene render continuo por el gaze y el estéreo.
    const guideAnimating = this.guideMixer !== null
    const active = xr || this.immersive !== 'none' || this.dirty || moving || pastAnimating || guideAnimating
    if (!active && !this.wasActive) return
    const settling = !active
    if (settling) {
      this.wasActive = false
    } else {
      this.wasActive = true
      this.dirty = false
    }
    const dt = settling ? 0 : Math.min(0.05, rawDt)
    if (dt > 0) this.time += dt

    // Inercia del arrastre
    if (this.pointers.size === 0 && this.lookVel.lengthSq() > 1e-6) {
      this.yaw += this.lookVel.x * dt
      if (!this.gyroEnabled) this.pitch = clamp(this.pitch + this.lookVel.y * dt, -85 * DEG, 85 * DEG)
      this.clampCameraBounds()
      this.lookVel.multiplyScalar(Math.pow(0.04, dt))
    }

    // Orientación
    this.rig.rotation.y = this.yaw
    if (!xr) {
      if (this.gyroEnabled && this.gyroHasData) {
        if (!this.gyroAlign) {
          const f = this.tmpV.set(0, 0, -1).applyQuaternion(this.gyroQ)
          const heading = Math.atan2(-f.x, -f.z)
          this.gyroAlign = new THREE.Quaternion().setFromAxisAngle(Y_AXIS, -heading)
        }
        this.camera.quaternion.copy(this.gyroAlign).multiply(this.gyroQ)
      } else if (!this.gyroEnabled) {
        this.camera.rotation.set(this.pitch, 0, 0, 'YXZ')
      }
    }

    // Desplazamiento (joystick, teclado, mandos XR)
    let mx = this.move.x
    let my = this.move.y
    if (this.keys.has('w') || this.keys.has('arrowup')) my += 1
    if (this.keys.has('s') || this.keys.has('arrowdown')) my -= 1
    if (this.keys.has('a')) mx -= 1
    if (this.keys.has('d')) mx += 1
    if (this.keys.has('arrowleft')) {
      this.yaw += 1.4 * dt
      this.clampCameraBounds()
    }
    if (this.keys.has('arrowright')) {
      this.yaw -= 1.4 * dt
      this.clampCameraBounds()
    }
    if (xr) {
      const session = this.renderer.xr.getSession()
      session?.inputSources.forEach((src) => {
        const ax = src.gamepad?.axes
        if (ax && ax.length >= 4) {
          if (Math.abs(ax[2]) > 0.15) mx += ax[2]
          if (Math.abs(ax[3]) > 0.15) my -= ax[3]
        }
      })
    }
    if (mx * mx + my * my > 0.0004) {
      const cam = xr ? this.renderer.xr.getCamera() : this.camera
      const fwd = cam.getWorldDirection(this.tmpV)
      fwd.y = 0
      if (fwd.lengthSq() < 1e-4) fwd.set(0, 0, -1)
      fwd.normalize()
      const right = this.tmpV2.crossVectors(fwd, THREE.Object3D.DEFAULT_UP).normalize()
      const len = Math.min(1, Math.hypot(mx, my))
      const nx = (mx / Math.max(1e-3, Math.hypot(mx, my))) * len
      const ny = (my / Math.max(1e-3, Math.hypot(mx, my))) * len
      this.rig.position.addScaledVector(fwd, ny * MOVE_SPEED * dt).addScaledVector(right, nx * MOVE_SPEED * dt)
      const r = Math.hypot(this.rig.position.x, this.rig.position.z)
      if (r > this.walkRadius) {
        this.rig.position.x *= this.walkRadius / r
        this.rig.position.z *= this.walkRadius / r
      }
      // Actualizar posición y animación de la guía virtual
      if (this.guideGroup) {
        this.positionGuide()
      }

    }

    // Las animaciones deben avanzar incluso cuando el visitante permanece quieto.
    if (this.guideMixer && dt > 0) this.guideMixer.update(dt)

    // Transición presente ↔ 1820
    this.pastValue += (this.pastTarget - this.pastValue) * Math.min(1, dt * 3.2)
    for (const m of this.gradeMaterials) {
      m.uniforms.uPast.value = this.pastValue
      m.uniforms.uCandle.value = this.candle
      m.uniforms.uTime.value = this.time
    }
    this.updateDust(dt)

    // Pulso de los anillos de navegación (estático al asentarse en reposo)
    const s = settling ? 1 : 1 + Math.sin(this.time * 3) * 0.08
    this.navRings.forEach((r) => r.scale.setScalar(s))

    this.updateGaze(dt)

    if (this.immersive === 'cardboard' && !xr) {
      this.stereo.render(this.scene, this.camera)
    } else {
      this.renderer.render(this.scene, this.camera)
      if (this.immersive === 'none') this.updateLabels()
    }
  }

  private updateDust(dt: number) {
    const m = this.dust.material as THREE.PointsMaterial
    m.opacity = this.pastValue * 0.75
    this.dust.visible = this.pastValue > 0.02
    if (!this.dust.visible) return
    this.camera.getWorldPosition(this.tmpV)
    this.dust.position.copy(this.tmpV)
    if (dt <= 0) return
    const pos = this.dust.geometry.getAttribute('position') as THREE.BufferAttribute
    const arr = pos.array as Float32Array
    for (let i = 0; i < arr.length; i += 3) {
      arr[i + 1] += dt * (0.04 + (i % 7) * 0.006)
      arr[i] += Math.sin(this.time * 0.6 + i) * dt * 0.03
      if (arr[i + 1] > 2) arr[i + 1] = -2
    }
    pos.needsUpdate = true
  }

  private updateLabels() {
    if (this.immersive !== 'none' || this.labels.length === 0) return
    const w = this.viewW
    const h = this.viewH
    this.camera.updateMatrixWorld()
    const inv = this.camera.matrixWorldInverse
    for (const l of this.labels) {
      const camSpace = this.tmpV.copy(l.world).applyMatrix4(inv)
      if (camSpace.z > -0.2) {
        l.el.style.opacity = '0'
        l.el.style.pointerEvents = 'none'
        continue
      }
      const p = this.tmpV2.copy(l.world).project(this.camera)
      const x = ((p.x + 1) / 2) * w
      const y = ((1 - p.y) / 2) * h
      const inside = x > -60 && x < w + 60 && y > -60 && y < h + 60
      l.el.style.transform = `translate3d(${x.toFixed(1)}px, ${y.toFixed(1)}px, 0) translate(-50%, -50%)`
      l.el.style.opacity = inside ? '1' : '0'
      l.el.style.pointerEvents = inside ? 'auto' : 'none'
    }
  }

  private onContextLost = (e: Event) => {
    e.preventDefault()
    this.renderer.setAnimationLoop(null)
  }

  private onContextRestored = () => {
    this.invalidate()
    this.renderer.setAnimationLoop(() => this.tick())
  }

  /* -------------------------------- Limpieza -------------------------------- */

  dispose() {
    this.disposed = true
    this.loadToken++
    this.renderer.setAnimationLoop(null)
    this.resizeObs.disconnect()
    const el = this.renderer.domElement
    el.removeEventListener('webglcontextlost', this.onContextLost)
    el.removeEventListener('webglcontextrestored', this.onContextRestored)
    el.removeEventListener('pointerdown', this.onPointerDown)
    el.removeEventListener('pointermove', this.onPointerMove)
    el.removeEventListener('pointerup', this.onPointerUp)
    el.removeEventListener('pointercancel', this.onPointerUp)
    el.removeEventListener('wheel', this.onWheel)
    window.removeEventListener('keydown', this.onKey)
    window.removeEventListener('keyup', this.onKey)
    window.removeEventListener('blur', this.onWindowBlur)
    window.removeEventListener('orientationchange', this.onScreenOrientation)
    window.removeEventListener('deviceorientation', this.onDeviceOrientation)
    void this.renderer.xr.getSession()?.end()
    this.clearSpace()

    // Liberar recursos de la guía virtual 3D
    if (this.guideGroup) {
      this.scene.remove(this.guideGroup)
      disposeObject(this.guideGroup)
      this.guideGroup = null
    }

    if (this.guideMixer) {
      this.guideMixer.stopAllAction()
      this.guideMixer = null
    }
    this.guideActions.clear()
    this.guideIdleAction = null
    this.guideTalkAction = null
    this.guideWaveAction = null

    this.closeInfoPanel()
    this.backdropCache.forEach((t) => t.dispose())
    this.textureCache.forEach((p) => void p.then((t) => this.releaseTexture(t)).catch(() => undefined))
    this.markerTextures.info.dispose()
    this.markerTextures.nav.dispose()
    disposeObject(this.dust, true)
    disposeObject(this.reticle, true)
    this.xrLines.forEach((l) => disposeObject(l, true))
    this.xrLines = []
    this.renderer.dispose()
    el.remove()
  }
}

/* -------------------------------------------------------------------------- */

function disposeObject(obj: THREE.Object3D, keepTextures = false) {
  obj.traverse((o) => {
    const m = o as THREE.Mesh
    if (m.geometry) m.geometry.dispose()
    const mats = (Array.isArray(m.material) ? m.material : m.material ? [m.material] : []) as THREE.Material[]
    for (const mat of mats) {
      if (!keepTextures) {
        for (const v of Object.values(mat as unknown as Record<string, unknown>)) {
          if (v instanceof THREE.Texture) v.dispose()
        }
      }
      mat.dispose()
    }
    ;(o as unknown as { dispose?: () => void }).dispose?.()
  })
}

function escapeHtml(s: string) {
  return s.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!)
}
