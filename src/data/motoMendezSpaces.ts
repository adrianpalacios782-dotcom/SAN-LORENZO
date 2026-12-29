
/**
 * Casa del Moto Méndez · San Lorenzo, Tarija (Bolivia)
 * Ecosistema turístico «Huella Chapaca» — «San Lorenzo te conquista»
 *
 * Estructura de datos de los 7 ambientes del recorrido 3D/VR:
 * fotografías reales, modelos Gaussian Splat (.spz/.ply) o .glb opcionales,
 * conexiones de navegación, hotspots históricos y guiones del guía virtual.
 *
 * Todas las rutas son relativas a la raíz web (carpeta /public).
 */

export type SpaceId =
  | 'exterior-fachada'
  | 'zaguan-recepcion'
  | 'galeria-reliquias'
  | 'dormitorio-historico'
  | 'balcon-mirador'
  | 'patio-mural'
  | 'jardin-pozo'

export type ModelFormat = 'spz' | 'ply' | 'glb'

export interface ModelSource {
  url: string
  format: ModelFormat
}

/** Coordenada normalizada sobre la fotografía (0..1, origen arriba-izquierda). */
export interface PhotoPoint {
  u: number
  v: number
}

export type Vec3 = [number, number, number]

export type HotspotIcon = 'info' | 'eye' | 'sword' | 'bed' | 'flame' | 'tree' | 'mural' | 'portrait' | 'medal' | 'well'

export interface InfoHotspot {
  id: string
  title: string
  /** Fecha o época mostrada en la tarjeta. */
  date: string
  description: string
  image: string
  /** object-position CSS para encuadrar la foto en la tarjeta. */
  imagePosition?: string
  icon: HotspotIcon
  /** Ubicación sobre la foto (modo de respaldo y aproximación en 3D). */
  at: PhotoPoint
  /** Posición exacta opcional en el espacio del modelo 3D (metros). */
  position3d?: Vec3
}

export interface NavHotspot {
  target: SpaceId
  label: string
  /** Posición horizontal sobre la foto (0..1) donde aparece el punto de suelo. */
  u: number
  /** Distancia al punto sobre el suelo (metros). */
  distance?: number
  /** Posición exacta opcional sobre el suelo del modelo 3D. */
  position3d?: Vec3
}

export interface GuideCue {
  text: string
  textEn?: string
  /** Segundo de inicio opcional (sincronía exacta con el .mp3). */
  start?: number
}

export interface ModelTransform {
  position?: Vec3
  /** Rotación Euler en radianes. Muchos splats generados vienen invertidos (π en X). */
  rotation?: Vec3
  scale?: number
}

export interface PanoramaConfig {
  /** Si es true, la imagen es una panorámica equirectangular 360° completa (2:1). */
  equirectangular?: boolean
  /** Si es true, la imagen es una panorámica cilíndrica horizontal (hasta 360° si hfov >= 360). */
  cylindrical?: boolean
  /** Campo de visión horizontal que cubre la foto (grados). */
  hfov: number
  /** Proporción inferior de la foto que se proyecta sobre el suelo (efecto de profundidad). */
  floorRatio: number
  /** Proporción superior de la foto que se curva como techo/cielo. */
  ceilingRatio: number
  /** Radio del entorno (metros). */
  radius: number
  /** Orientación inicial de la cámara (grados, 0 = centro de la foto). */
  initialYaw?: number
  initialPitch?: number
}

export interface MotoMendezSpace {
  id: SpaceId
  order: number
  name: string
  shortName: string
  level: 'Exterior' | 'Planta baja' | 'Planta alta' | 'Patio' | 'Jardín'
  summary: string
  image: string
  /** Variante más liviana (ej. 1440×720) para celulares y dispositivos con poca RAM. */
  imageMobile?: string
  /** Miniatura cuadrada ligera (160×160) para la lista del mapa. */
  thumbnail?: string
  gallery?: string[]
  panorama: PanoramaConfig
  models: {
    present: ModelSource[]
    past: ModelSource[]
  }
  modelTransform?: ModelTransform
  /** Radio máximo de desplazamiento con el joystick (metros). */
  walkRadius?: number
  nav: NavHotspot[]
  hotspots: InfoHotspot[]
  guide: {
    title: string
    /** Ruta del .mp3 de la sala; vacío = usar voz sintetizada (TTS). */
    audio: string
    cues: GuideCue[]
    /** Textos del chat conversacional con IA (guía conversacional). */
    chat: {
      greeting: string
      suggestions: string[]
    }
  }
  past: {
    caption: string
    /** Iluminación de la recreación: interior (velas/faroles) o exterior (sol de época). */
    lighting: 'candle' | 'daylight'
  }
  /** Posición en el mapa esquemático del recorrido (0..100). */
  map: { x: number; y: number }
}

const IMG = '/images/moto-mendez'
const MODELS = '/models/moto-mendez'

/**
 * Poner en `true` cuando se suban modelos 3D reales (.spz/.ply/.glb) a
 * `public/models/moto-mendez/`; mientras esté en `false` no se sondea el servidor.
 */
const MODELS_ENABLED = false

/** Genera las rutas candidatas (.spz → .ply → .glb) para un archivo base. */
const modelCandidates = (base: string): ModelSource[] =>
  MODELS_ENABLED
    ? [
        { url: `${MODELS}/${base}.spz`, format: 'spz' },
        { url: `${MODELS}/${base}.ply`, format: 'ply' },
        { url: `${MODELS}/${base}.glb`, format: 'glb' },
      ]
    : []

const models = (base: string) => ({
  present: modelCandidates(base),
  past: modelCandidates(`${base}-1820`),
})

/** Transformación por defecto para splats generados (convención OpenCV → Three.js). */
const SPLAT_DEFAULT: ModelTransform = { position: [0, 0, 0], rotation: [Math.PI, 0, 0], scale: 1 }

export const MOTO_MENDEZ_SPACES: MotoMendezSpace[] = [
  {
    id: 'exterior-fachada',
    order: 1,
    name: 'Fachada Esquinera y Balcón',
    shortName: 'Fachada',
    level: 'Exterior',
    summary:
      'Casona colonial blanca de dos plantas, con zócalo de piedra, techo de teja y el célebre balcón esquinero de madera oscura.',
    image: `${IMG}/01-fachada-360.webp`,
    imageMobile: `${IMG}/01-fachada-360-m.webp`,
    thumbnail: `${IMG}/thumbs/01-fachada.jpg`,
    gallery: [`${IMG}/moto-mendez-referencia.webp`],
    panorama: { equirectangular: false, cylindrical: true, hfov: 175, floorRatio: 0, ceilingRatio: 0, radius: 20, initialYaw: 21, initialPitch: 0 },
    models: models('01-fachada'),
    modelTransform: SPLAT_DEFAULT,
    walkRadius: 1.6,
    nav: [{ target: 'zaguan-recepcion', label: 'Entrar al zaguán', u: 0.615, distance: 4.8 }],
    hotspots: [
      {
        id: 'balcon-esquinero',
        title: 'El balcón esquinero',
        date: 'Época colonial · s. XVIII–XIX',
        description:
          'El balcón volado de madera oscura, con balaustres torneados y arcos de medio punto, domina la esquina de la casona. Era el lugar desde donde la familia observaba la vida de la calle y las procesiones del pueblo. Hoy es una de las imágenes más reconocibles de San Lorenzo.',
        image: `${IMG}/01-fachada.webp`,
        imagePosition: '50% 25%',
        icon: 'eye',
        at: { u: 0.62, v: 0.25 },
      },
      {
        id: 'cartel-libertadores',
        title: '«Casa de los Libertadores de América»',
        date: 'Homenaje patrimonial',
        description:
          'La placa sobre el portón recuerda que esta casa perteneció a José Eustaquio Méndez, el «Moto» Méndez (San Lorenzo, 1784 – 1841), caudillo de las guerrillas de la independencia en el valle de Tarija.',
        image: `${IMG}/01-fachada.webp`,
        imagePosition: '50% 45%',
        icon: 'info',
        at: { u: 0.618, v: 0.485 },
      },
      {
        id: 'zocalo-piedra',
        title: 'Muros de adobe y zócalo de piedra',
        date: 'Técnica constructiva tradicional',
        description:
          'Gruesos muros de adobe encalado se apoyan sobre un zócalo de piedra de río que los protege de la humedad. El techo de teja colonial sobre estructura de madera completa la arquitectura típica de los valles chapacos.',
        image: `${IMG}/moto-mendez-referencia.webp`,
        imagePosition: '50% 65%',
        icon: 'info',
        at: { u: 0.78, v: 0.78 },
      },
    ],
    guide: {
      title: 'Bienvenidos a la casa del Moto Méndez',
      audio: '/audio/bienvenida-san-lorenzo.mp3',
      cues: [
        {
          text: 'Bienvenidos a San Lorenzo, en el corazón del valle de Tarija. San Lorenzo te conquista.',
          textEn: 'Welcome to San Lorenzo, in the heart of the Tarija Valley. San Lorenzo will captivate you.',
        },
        {
          text: 'Frente a nosotros se levanta la casona donde vivió José Eustaquio Méndez, conocido por todos como el Moto Méndez.',
          textEn: 'Before us stands the historic house where José Eustaquio Méndez lived, known to everyone as Moto Méndez.',
        },
        {
          text: 'Sus muros de adobe encalado, el zócalo de piedra y el techo de teja conservan la arquitectura colonial de los valles chapacos.',
          textEn: 'Its whitewashed adobe walls, stone base, and tiled roof preserve the colonial architecture of the Chapaco valleys.',
        },
        {
          text: 'Observen el balcón esquinero de madera oscura: es el símbolo de esta casa y de todo el pueblo.',
          textEn: 'Notice the dark wooden corner balcony: it is a symbol of this house and the entire town.',
        },
        {
          text: 'Sobre la puerta, una placa la recuerda como Casa de los Libertadores de América. Crucemos juntos el zaguán.',
          textEn: 'Above the door, a plaque commemorates it as the House of the Liberators of America. Let us walk through the entrance hall together.',
        },
      ],
      chat: {
        greeting:
          '¡Bienvenido a Huella Chapaca! Estamos frente a la casa del Moto Méndez. Puedo contarte sobre su arquitectura, su balcón o quién fue Eustaquio Méndez. ¿Qué te gustaría saber?',
        suggestions: [
          '¿Cómo está construida la casona?',
          '¿Qué tiene de especial el balcón esquinero?',
          '¿Quién fue el Moto Méndez?',
        ],
      },
    },
    past: {
      caption: 'Hacia 1820 la calle era de tierra apisonada y la casona, recién encalada, servía de punto de reunión de los montoneros del valle.',
      lighting: 'daylight',
    },
    map: { x: 18, y: 84 },
  },
  {
    id: 'zaguan-recepcion',
    order: 2,
    name: 'Zaguán de Ingreso',
    shortName: 'Zaguán',
    level: 'Planta baja',
    summary:
      'Entrada bajo el cartel «Casa de los Libertadores de América», con piso de ladrillo pastelero y el retrato de Eustaquio Méndez.',
    image: `${IMG}/02-zaguan-360.webp`,
    imageMobile: `${IMG}/02-zaguan-360-m.webp`,
    thumbnail: `${IMG}/thumbs/02-zaguan.jpg`,
    panorama: { equirectangular: false, hfov: 84, floorRatio: 0.16, ceilingRatio: 0.1, radius: 5.5, initialYaw: 0, initialPitch: 0 },
    models: models('02-zaguan'),
    modelTransform: SPLAT_DEFAULT,
    walkRadius: 1.8,
    nav: [
      { target: 'galeria-reliquias', label: 'Galería principal', u: 0.82, distance: 3.2 },
      { target: 'exterior-fachada', label: 'Volver a la fachada', u: 0.59, distance: 3.6 },
    ],
    hotspots: [
      {
        id: 'retrato-mendez',
        title: 'Retrato de Eustaquio Méndez',
        date: '1784 – 1841',
        description:
          'El retrato muestra al caudillo chapaco con su sombrero de ala ancha. Una herida de combate le dejó la mano mutilada; en el habla del valle, «moto» significa precisamente eso, y así nació el apodo con el que pasó a la historia.',
        image: `${IMG}/02b-retrato-mendez.webp`,
        imagePosition: '50% 25%',
        icon: 'portrait',
        at: { u: 0.6, v: 0.52 },
      },
      {
        id: 'la-tablada',
        title: 'La Tablada, 15 de abril de 1817',
        date: '15 · IV · 1817',
        description:
          'El cartel conmemorativo recuerda los 200 años de la Batalla de La Tablada, victoria patriota que liberó Tarija del dominio realista. Las fuerzas guerrilleras del valle, entre ellas los montoneros de Méndez, fueron decisivas en la jornada.',
        image: `${IMG}/02-zaguan.webp`,
        imagePosition: '82% 45%',
        icon: 'medal',
        at: { u: 0.83, v: 0.46 },
      },
      {
        id: 'piso-pastelero',
        title: 'Piso de ladrillo pastelero',
        date: 'Tradición constructiva colonial',
        description:
          'El zaguán conserva el piso de ladrillo pastelero cocido en hornos locales: piezas cuadradas y delgadas que mantienen fresco el interior en los veranos del valle.',
        image: `${IMG}/02-zaguan.webp`,
        imagePosition: '60% 92%',
        icon: 'info',
        at: { u: 0.6, v: 0.9 },
      },
    ],
    guide: {
      title: 'El zaguán de los libertadores',
      audio: '/audio/Zaguán-de-los-libertadores.mp3',
      cues: [
        {
          text: 'Entramos al zaguán, el espacio que unía la calle con la vida íntima de la casa.',
          textEn: 'We enter the entrance hall, the space that connected the street with the private life of the house.',
        },
        {
          text: 'Bajo nuestros pies, el ladrillo pastelero, cocido en los hornos del propio valle.',
          textEn: 'Beneath our feet is traditional baked brick, fired in the ovens of the valley itself.',
        },
        {
          text: 'Al frente nos mira Eustaquio Méndez. Una herida de batalla le dejó la mano mutilada, moto en el habla chapaca, y de allí su apodo.',
          textEn: 'Before us is Eustaquio Méndez. A battle wound left one of his hands mutilated. In local Chapaco speech, “moto” means mutilated, which is where his nickname comes from.',
        },
        {
          text: 'El cartel recuerda la Batalla de La Tablada, el quince de abril de mil ochocientos diecisiete, cuando Tarija se liberó del dominio realista.',
          textEn: 'The sign commemorates the Battle of La Tablada, on April fifteenth, eighteen seventeen, when Tarija was freed from royalist rule.',
        },
        {
          text: 'A la izquierda nos espera la galería principal, donde se guardan sus reliquias.',
          textEn: 'The main gallery awaits us on the left, where his historical relics are preserved.',
        },
      ],
      chat: {
        greeting:
          'Estamos en el zaguán, la entrada que unía la calle con la vida de la casa. ¿Quieres saber por qué le decían «Moto», qué pasó en La Tablada o qué es el ladrillo pastelero?',
        suggestions: [
          '¿Por qué le decían «Moto» Méndez?',
          '¿Qué fue la Batalla de La Tablada?',
          '¿Qué es el piso de ladrillo pastelero?',
        ],
      },
    },
    past: {
      caption: 'En 1820 el zaguán recibía a caballo a los partidarios del Moto; aquí se dejaban monturas, ponchos y lanzas.',
      lighting: 'candle',
    },
    map: { x: 30, y: 70 },
  },
  {
    id: 'galeria-reliquias',
    order: 3,
    name: 'Galería Principal · Sala de Armas',
    shortName: 'Galería',
    level: 'Planta baja',
    summary:
      'Salón alargado con techo alto a dos aguas de vigas de madera y cañahueca, faroles hexagonales, cuadros y vitrinas con reliquias y medallas.',
    image: `${IMG}/03-galeria-360.webp`,
    imageMobile: `${IMG}/03-galeria-360-m.webp`,
    thumbnail: `${IMG}/thumbs/03-galeria.jpg`,
    gallery: [`${IMG}/03b-galeria-techo.webp`, `${IMG}/03c-galeria-vitrinas.webp`],
    panorama: { equirectangular: false, cylindrical: true, hfov: 265, floorRatio: 0, ceilingRatio: 0, radius: 20, initialYaw: 32, initialPitch: 0 },
    models: models('03-galeria'),
    modelTransform: SPLAT_DEFAULT,
    walkRadius: 1.6,
    nav: [
      { target: 'patio-mural', label: 'Salir al patio', u: 0.745, distance: 5.0 },
      { target: 'dormitorio-historico', label: 'Dormitorio histórico', u: 0.085, distance: 4.8 },
      { target: 'balcon-mirador', label: 'Subir al balcón', u: 0.04, distance: 4.8 },
      { target: 'zaguan-recepcion', label: 'Volver al zaguán', u: 0.125, distance: 4.8 },
    ],
    hotspots: [
      {
        id: 'sable-belgrano',
        title: 'El sable de Belgrano',
        date: 'Guerra de la Independencia · c. 1817',
        description:
          'Entre las armas de la vitrina central destaca el sable que, según la tradición tarijeña, el general Manuel Belgrano obsequió al Moto Méndez en reconocimiento a su valor. Lo acompañan lanzas, espuelas y armas blancas usadas por los montoneros del valle.',
        image: `${IMG}/03c-galeria-vitrinas.webp`,
        imagePosition: '50% 50%',
        icon: 'sword',
        at: { u: 0.41, v: 0.84 },
      },
      {
        id: 'medallas',
        title: 'Medallas y documentos',
        date: 'Siglo XIX',
        description:
          'Las vitrinas laterales guardan condecoraciones, documentos y objetos personales que narran la vida del caudillo y su lucha por la independencia y la identidad tarijeña.',
        image: `${IMG}/03-galeria.webp`,
        imagePosition: '50% 50%',
        icon: 'medal',
        at: { u: 0.625, v: 0.73 },
      },
      {
        id: 'carga-montonera',
        title: 'La carga de los montoneros',
        date: 'Óleo conmemorativo',
        description:
          'El gran cuadro del fondo representa la carga de la caballería gaucha chapaca. Armados con lanzas y conocedores de cada quebrada, los montoneros hostigaron durante años a los ejércitos realistas.',
        image: `${IMG}/03d-galeria-carga.webp`,
        imagePosition: '50% 50%',
        icon: 'mural',
        at: { u: 0.745, v: 0.18 },
      },
      {
        id: 'techo-canahueca',
        title: 'Techo de vigas y cañahueca',
        date: 'Arquitectura colonial',
        description:
          'La cubierta a dos aguas combina vigas de madera rolliza con un entramado de cañahueca amarrada, sobre el que se asienta el barro y la teja. Los faroles hexagonales evocan la iluminación de época.',
        image: `${IMG}/03b-galeria-techo.webp`,
        imagePosition: '50% 25%',
        icon: 'info',
        at: { u: 0.68, v: 0.07 },
      },
    ],
    guide: {
      title: 'La sala de armas',
      audio: '/audio/La-sala-de-armas.mp3',
      cues: [
        {
          text: 'Esta es la galería principal, el corazón del museo.',
          textEn: 'This is the main gallery, the heart of the museum.',
        },
        {
          text: 'Levanten la mirada: vigas de madera y cañahueca sostienen el techo a dos aguas, como en tiempos de la colonia.',
          textEn: 'Look up: wooden beams and cañahueca reeds support the pitched roof, just as they did in colonial times.',
        },
        {
          text: 'En la vitrina central se conservan armas de la independencia. La tradición cuenta que uno de estos sables fue un obsequio del general Manuel Belgrano al Moto Méndez.',
          textEn: 'Weapons from the independence period are preserved in the central display case. According to local tradition, one of these sabers was a gift from General Manuel Belgrano to Moto Méndez.',
        },
        {
          text: 'Al fondo, el óleo de la carga montonera recuerda a los gauchos chapacos que defendieron el valle, lanza en mano.',
          textEn: 'At the back, the oil painting of the mounted charge recalls the Chapaco gauchos who defended the valley with lances in hand.',
        },
        {
          text: 'Desde aquí pueden pasar al dormitorio, subir al balcón o salir al patio central.',
          textEn: 'From here, you can visit the bedroom, go up to the balcony, or step out into the central courtyard.',
        },
      ],
      chat: {
        greeting:
          'Bienvenido a la galería principal, el corazón del museo. Aquí se guardan armas, medallas y el óleo de los montoneros. ¿Sobre cuál te gustaría conversar?',
        suggestions: [
          '¿Qué cuenta la tradición del sable de Belgrano?',
          '¿Quiénes eran los montoneros del valle?',
          '¿Cómo es el techo de cañahueca?',
        ],
      },
    },
    past: {
      caption: 'Recreación: hacia 1820 esta sala era el gran salón de la casa, iluminado por velas de sebo y lleno de aperos, monturas y armas listas para el combate.',
      lighting: 'candle',
    },
    map: { x: 48, y: 62 },
  },
  {
    id: 'dormitorio-historico',
    order: 4,
    name: 'Dormitorio Histórico',
    shortName: 'Dormitorio',
    level: 'Planta baja',
    summary:
      'Habitación con arco de madera que conserva la cama rústica de Eustaquio «Moto» Méndez y la cama tallada del Compatriota Avilés.',
    image: `${IMG}/04-dormitorio-360.webp`,
    imageMobile: `${IMG}/04-dormitorio-360-m.webp`,
    thumbnail: `${IMG}/thumbs/04-dormitorio.jpg`,
    panorama: { equirectangular: false, cylindrical: true, hfov: 265, floorRatio: 0, ceilingRatio: 0, radius: 20, initialYaw: -32, initialPitch: 0 },
    models: models('04-dormitorio'),
    modelTransform: SPLAT_DEFAULT,
    walkRadius: 1.4,
    nav: [
      { target: 'galeria-reliquias', label: 'Volver a la galería', u: 0.04, distance: 4.8 },
      { target: 'balcon-mirador', label: 'Salir al balcón', u: 0.695, distance: 4.8 },
    ],
    hotspots: [
      {
        id: 'cama-moto',
        title: 'La cama del Moto Méndez',
        date: 'Primera mitad del s. XIX',
        description:
          'Sencilla cama de cuatro postes y tablillas de madera, de factura rústica y local. Refleja la austeridad con la que vivió el caudillo, que pasó sus últimos años en San Lorenzo, donde falleció en 1841.',
        image: `${IMG}/04-dormitorio.webp`,
        imagePosition: '45% 50%',
        icon: 'bed',
        at: { u: 0.14, v: 0.56 },
      },
      {
        id: 'cama-aviles',
        title: 'Cama tallada del Compatriota Avilés',
        date: 'Siglo XIX',
        description:
          'Frente a la cama del Moto, una cama de cabecera tallada con motivos vegetales y balaustres torneados, atribuida por la museografía al compatriota Avilés. Su ornamentación contrasta con la sencillez del lecho del caudillo.',
        image: `${IMG}/04b-cama-aviles.webp`,
        imagePosition: '50% 50%',
        icon: 'bed',
        at: { u: 0.46, v: 0.5 },
      },
      {
        id: 'arco-puerta',
        title: 'Arco y puerta de madera',
        date: 'Época colonial',
        description:
          'El vano en arco de medio punto, excavado en el grueso muro de adobe, conserva una puerta maciza de madera tallada a mano.',
        image: `${IMG}/04-dormitorio.webp`,
        imagePosition: '85% 45%',
        icon: 'info',
        at: { u: 0.28, v: 0.36 },
      },
    ],
    guide: {
      title: 'El descanso del caudillo',
      audio: '/audio/El-descanso-del-caudillo.mp3',
      cues: [
        {
          text: 'Entramos en la habitación más íntima de la casa.',
          textEn: 'We enter the most private room in the house.',
        },
        {
          text: 'A la izquierda, la cama rústica de cuatro postes que perteneció a Eustaquio Méndez.',
          textEn: 'On the left is the rustic four-poster bed that belonged to Eustaquio Méndez.',
        },
        {
          text: 'Su sencillez habla de un hombre del campo, que tras la guerra volvió a su tierra y a su gente.',
          textEn: 'Its simplicity tells the story of a country man who returned to his homeland and his people after the war.',
        },
        {
          text: 'A la derecha, la cama tallada atribuida al compatriota Avilés, con sus balaustres torneados.',
          textEn: 'On the right is the carved bed attributed to Compatriota Avilés, with its turned wooden balusters.',
        },
        {
          text: 'Aquí, en San Lorenzo, el Moto Méndez vivió sus últimos años hasta su muerte en mil ochocientos cuarenta y uno.',
          textEn: 'Here in San Lorenzo, Moto Méndez spent his final years until his death in eighteen forty-one.',
        },
      ],
      chat: {
        greeting:
          'Entramos a la habitación más íntima de la casa. Podemos conversar sobre las camas que se conservan aquí y los últimos años del Moto Méndez.',
        suggestions: [
          '¿Cómo es la cama del Moto Méndez?',
          '¿De quién es la cama tallada?',
          '¿Dónde pasó sus últimos años Eustaquio Méndez?',
        ],
      },
    },
    past: {
      caption: 'Recreación: en 1820 la habitación tenía piso de tierra apisonada, un baúl de cuero, ponchos de lana y una vela sobre un taburete.',
      lighting: 'candle',
    },
    map: { x: 70, y: 58 },
  },
  {
    id: 'balcon-mirador',
    order: 5,
    name: 'Balcón Superior · Mirador',
    shortName: 'Balcón',
    level: 'Planta alta',
    summary:
      'Plataforma alta con piso de tablones y balaustrada torneada, con vista a las calles coloniales de San Lorenzo.',
    image: `${IMG}/05-balcon-360.webp`,
    imageMobile: `${IMG}/05-balcon-360-m.webp`,
    thumbnail: `${IMG}/thumbs/05-balcon.jpg`,
    panorama: { equirectangular: false, hfov: 74, floorRatio: 0.2, ceilingRatio: 0.14, radius: 5.5, initialYaw: 0, initialPitch: 2 },
    models: models('05-balcon'),
    modelTransform: SPLAT_DEFAULT,
    walkRadius: 1.2,
    nav: [
      { target: 'dormitorio-historico', label: 'Volver al dormitorio', u: 0.18, distance: 2.8 },
      { target: 'galeria-reliquias', label: 'Bajar a la galería', u: 0.82, distance: 2.8 },
      { target: 'exterior-fachada', label: 'Ir a la calle', u: 0.44, distance: 3.4 },
    ],
    hotspots: [
      {
        id: 'balaustrada',
        title: 'Balaustrada torneada',
        date: 'Carpintería colonial',
        description:
          'Los balaustres de madera torneada y el piso de tablones son obra de carpinteros del valle. En fechas festivas, el balcón se adorna con guirnaldas de flores, como las que se ven en la fotografía.',
        image: `${IMG}/05-balcon.webp`,
        imagePosition: '50% 75%',
        icon: 'info',
        at: { u: 0.42, v: 0.56 },
      },
      {
        id: 'vista-san-lorenzo',
        title: 'Las calles de San Lorenzo',
        date: 'Pueblo colonial',
        description:
          'Desde el mirador se aprecian los tejados de teja y las casas encaladas del casco antiguo de San Lorenzo, a pocos kilómetros de la ciudad de Tarija. El pueblo es famoso por la fiesta de San Lorenzo y sus danzantes chunchos.',
        image: `${IMG}/05-balcon.webp`,
        imagePosition: '50% 45%',
        icon: 'eye',
        at: { u: 0.48, v: 0.35 },
      },
      {
        id: 'cerros-valle',
        title: 'Los cerros del valle',
        date: 'Paisaje chapaco',
        description:
          'Al fondo asoman las serranías que rodean el valle central de Tarija: el territorio que los montoneros conocían palmo a palmo y que convirtieron en su mejor aliado.',
        image: `${IMG}/05-balcon.webp`,
        imagePosition: '50% 25%',
        icon: 'tree',
        at: { u: 0.34, v: 0.28 },
      },
    ],
    guide: {
      title: 'El mirador del pueblo',
      audio: '/audio/El-mirador-del-pueblo.mp3',
      cues: [
        {
          text: 'Hemos subido al balcón, el mirador de la casa.',
          textEn: 'We have reached the balcony, the lookout point of the house.',
        },
        {
          text: 'Sientan los tablones bajo los pies y la balaustrada torneada que enmarca la vista.',
          textEn: 'Notice the wooden floorboards beneath your feet and the turned balustrade framing the view.',
        },
        {
          text: 'Desde aquí se dominan las calles coloniales de San Lorenzo y sus tejados de teja.',
          textEn: 'From here, you can see the colonial streets of San Lorenzo and their traditional tiled rooftops.',
        },
        {
          text: 'Al fondo, los cerros del valle: el territorio que los montoneros conocían palmo a palmo.',
          textEn: 'In the distance are the hills of the valley, a landscape the mounted guerrilla fighters knew intimately.',
        },
        {
          text: 'Bajemos ahora para descubrir el patio central de la casa.',
          textEn: 'Let us go downstairs now to discover the central courtyard of the house.',
        },
      ],
      chat: {
        greeting:
          'Estamos en el balcón superior, el mirador de la casa. Desde aquí se ven las calles de San Lorenzo y los cerros del valle. ¿Qué te gustaría conocer?',
        suggestions: [
          '¿Cómo es la balaustrada del balcón?',
          '¿Qué se ve desde este mirador?',
          '¿Qué se celebra en San Lorenzo?',
        ],
      },
    },
    past: {
      caption: 'Recreación: en 1820 desde aquí se vigilaba el camino; un jinete al galope anunciaba la llegada de las tropas.',
      lighting: 'daylight',
    },
    map: { x: 22, y: 60 },
  },
  {
    id: 'patio-mural',
    order: 6,
    name: 'Patio Central, Horno y Mural',
    shortName: 'Patio',
    level: 'Patio',
    summary:
      'Patio empedrado con árbol centenario, horno tradicional de barro revestido en teja y corredor con el gran mural tallado en madera.',
    image: `${IMG}/06-patio-360.webp`,
    imageMobile: `${IMG}/06-patio-360-m.webp`,
    thumbnail: `${IMG}/thumbs/06-patio.jpg`,
    gallery: [`${IMG}/06b-mural.webp`, `${IMG}/06c-horno.webp`],
    panorama: { equirectangular: false, cylindrical: true, hfov: 270, floorRatio: 0, ceilingRatio: 0, radius: 20, initialYaw: -32, initialPitch: 0 },
    models: models('06-patio'),
    modelTransform: SPLAT_DEFAULT,
    walkRadius: 1.8,
    nav: [
      { target: 'jardin-pozo', label: 'Jardín y pozo', u: 0.09, distance: 5.2 },
      { target: 'galeria-reliquias', label: 'Volver a la galería', u: 0.935, distance: 5.0 },
    ],
    hotspots: [
      {
        id: 'arbol-centenario',
        title: 'El árbol centenario',
        date: 'Más de un siglo de historia',
        description:
          'Un molle de tronco retorcido da sombra al patio empedrado. Testigo silencioso de generaciones, es el punto de encuentro de la casa y uno de sus rincones más fotografiados.',
        image: `${IMG}/06-patio.webp`,
        imagePosition: '50% 45%',
        icon: 'tree',
        at: { u: 0.35, v: 0.36 },
      },
      {
        id: 'horno-barro',
        title: 'Horno de barro',
        date: 'Tradición chapaca',
        description:
          'El horno de barro, con su cúpula revestida de fragmentos de teja, es el alma de la cocina chapaca: en él se hornean el pan casero, los rosquetes y las empanadas blanqueadas de las fiestas del valle.',
        image: `${IMG}/06c-horno.webp`,
        imagePosition: '50% 50%',
        icon: 'flame',
        at: { u: 0.215, v: 0.49 },
      },
      {
        id: 'mural-tallado',
        title: 'El gran mural tallado',
        date: 'Relieve contemporáneo',
        description:
          'En el corredor, un gran relieve narra la vida del Moto Méndez: la carga de la caballería montonera, su rostro tras los barrotes del cautiverio, la casa con su balcón y su muerte en San Lorenzo, con un crucifijo entre las manos.',
        image: `${IMG}/06b-mural.webp`,
        imagePosition: '50% 50%',
        icon: 'mural',
        at: { u: 0.41, v: 0.52 },
      },
    ],
    guide: {
      title: 'El patio de la memoria',
      audio: '/audio/El-patio-de-la-memoria.mp3',
      cues: [
        {
          text: 'Salimos al patio central, empedrado con piedra de río.',
          textEn: 'We step into the central courtyard, paved with river stones.',
        },
        {
          text: 'El árbol centenario da sombra a todo el conjunto, como lo ha hecho durante generaciones.',
          textEn: 'The centuries-old tree casts its shade over the entire courtyard, as it has for generations.',
        },
        {
          text: 'A la izquierda, el horno de barro revestido en teja, donde se hornean el pan y los rosquetes chapacos.',
          textEn: 'On the left is the clay oven covered with roof tiles, where traditional Chapaco bread and rosquetes are baked.',
        },
        {
          text: 'En el corredor, el gran mural tallado narra la vida del Moto: la carga montonera, el cautiverio y su muerte en esta casa.',
          textEn: 'In the corridor, the large carved mural tells the story of Moto Méndez: the mounted guerrilla charge, his captivity, and his death in this house.',
        },
        {
          text: 'Sigamos hacia el jardín posterior, donde nos espera el antiguo pozo.',
          textEn: 'Let us continue to the back garden, where the old well awaits us.',
        },
      ],
      chat: {
        greeting:
          'Llegamos al patio central, con su árbol centenario, el horno de barro y el gran mural. ¿Sobre cuál de estos rincones quieres preguntarme?',
        suggestions: [
          '¿Qué escenas cuenta el mural tallado?',
          '¿Qué se hornea en el horno de barro?',
          '¿Qué árbol da sombra al patio?',
        ],
      },
    },
    past: {
      caption: 'Recreación: en 1820 el patio era el centro de la vida doméstica; el horno humeaba al alba y los caballos descansaban a la sombra.',
      lighting: 'daylight',
    },
    map: { x: 56, y: 36 },
  },
  {
    id: 'jardin-pozo',
    order: 7,
    name: 'Jardín Posterior y Pozo',
    shortName: 'Jardín',
    level: 'Jardín',
    summary:
      'Área verde con higuera, pozo circular de piedra con estructura de madera y siluetas folclóricas chapacas.',
    image: `${IMG}/07-jardin-pozo-360.webp`,
    imageMobile: `${IMG}/07-jardin-pozo-360-m.webp`,
    thumbnail: `${IMG}/thumbs/07-jardin-pozo.jpg`,
    panorama: { equirectangular: false, cylindrical: true, hfov: 265, floorRatio: 0, ceilingRatio: 0, radius: 20, initialYaw: -26, initialPitch: 0 },
    models: models('07-jardin-pozo'),
    modelTransform: SPLAT_DEFAULT,
    walkRadius: 1.8,
    nav: [
      { target: 'patio-mural', label: 'Volver al patio', u: 0.78, distance: 5.0 },
      { target: 'exterior-fachada', label: 'Salir a la calle', u: 0.945, distance: 5.0 },
    ],
    hotspots: [
      {
        id: 'pozo',
        title: 'El pozo de piedra',
        date: 'Época colonial',
        description:
          'Pozo circular de piedra con su estructura de madera para la roldana. Antes del agua potable, proveía a la casa de agua para beber, cocinar y regar la huerta.',
        image: `${IMG}/07b-pozo.webp`,
        imagePosition: '50% 50%',
        icon: 'well',
        at: { u: 0.355, v: 0.47 },
      },
      {
        id: 'higuera',
        title: 'La higuera',
        date: 'Huerta tradicional',
        description:
          'La higuera es infaltable en las casas del valle chapaco. Sus frutos se comían frescos o se convertían en dulces y arropes caseros.',
        image: `${IMG}/07-jardin-pozo.webp`,
        imagePosition: '50% 35%',
        icon: 'tree',
        at: { u: 0.425, v: 0.18 },
      },
      {
        id: 'siluetas-chapacas',
        title: 'Siluetas folclóricas chapacas',
        date: 'Identidad tarijeña',
        description:
          'Las siluetas pintadas representan al chapaco con sombrero y poncho y a la chapaca con su pollera, bailando la cueca tarijeña: un homenaje a la música, la copla y la alegría del valle.',
        image: `${IMG}/07c-silueta.webp`,
        imagePosition: '50% 45%',
        icon: 'info',
        at: { u: 0.385, v: 0.62 },
      },
    ],
    guide: {
      title: 'El jardín chapaco',
      audio: '/audio/El-jardín-chapaco.mp3',
      cues: [
        {
          text: 'Llegamos al jardín posterior, un rincón verde y sereno.',
          textEn: 'We have arrived at the back garden, a peaceful green corner.',
        },
        {
          text: 'La higuera y el pozo de piedra recuerdan la vida cotidiana de una casa de campo del valle.',
          textEn: 'The fig tree and stone well recall everyday life in a country house in the valley.',
        },
        {
          text: 'Las siluetas pintadas rinden homenaje al chapaco y la chapaca, a la cueca y a la copla tarijeña.',
          textEn: 'The painted silhouettes pay tribute to Chapaco men and women, as well as to Tarija’s cueca dance and traditional folk songs.',
        },
        {
          text: 'Así termina nuestro recorrido por la casa del Moto Méndez, héroe de la independencia y orgullo de Tarija.',
          textEn: 'This brings our tour of Moto Méndez’s house to an end, honoring a hero of independence and a source of pride for Tarija.',
        },
        {
          text: 'Gracias por acompañarnos. Recuerden: San Lorenzo te conquista.',
          textEn: 'Thank you for joining us. Remember: San Lorenzo will captivate you.',
        },
      ],
      chat: {
        greeting:
          'Estamos en el jardín posterior. Aquí están el pozo de piedra, la higuera y las siluetas chapacas. ¿Qué te gustaría descubrir de este rincón?',
        suggestions: [
          '¿Para qué servía el pozo de piedra?',
          '¿Qué representan las siluetas pintadas?',
          '¿Por qué es típica la higuera en el valle?',
        ],
      },
    },
    past: {
      caption: 'Recreación: en 1820 aquí estaba la huerta familiar, con maíz, higueras y el pozo como única fuente de agua.',
      lighting: 'daylight',
    },
    map: { x: 80, y: 18 },
  },
]

export const SPACES_BY_ID: Record<SpaceId, MotoMendezSpace> = Object.fromEntries(
  MOTO_MENDEZ_SPACES.map((s) => [s.id, s]),
) as Record<SpaceId, MotoMendezSpace>

export const INITIAL_SPACE: SpaceId = 'exterior-fachada'

/** Conexiones únicas para dibujar el mapa del recorrido. */
export const MAP_LINKS: [SpaceId, SpaceId][] = (() => {
  const seen = new Set<string>()
  const links: [SpaceId, SpaceId][] = []
  for (const s of MOTO_MENDEZ_SPACES) {
    for (const n of s.nav) {
      const key = [s.id, n.target].sort().join('|')
      if (!seen.has(key)) {
        seen.add(key)
        links.push([s.id, n.target])
      }
    }
  }
  return links
})()
