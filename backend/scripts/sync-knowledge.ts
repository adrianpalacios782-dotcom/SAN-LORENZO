/**
 * Genera backend/src/data/knowledge.json a partir de src/data/motoMendezSpaces.ts,
 * que es la fuente única de contenido del recorrido (descripciones, hotspots y guion).
 *
 * Ejecutar desde backend/:  npm run sync-knowledge
 */
import { writeFile } from 'node:fs/promises'
import { MOTO_MENDEZ_SPACES, type SpaceId } from '../../src/data/motoMendezSpaces.ts'

const PENDING_STATUS =
  'Contenido preliminar extraído del guion y las fichas del recorrido virtual; pendiente de validación patrimonial con fuentes documentales.'

const SPECIFIC_PENDING: Record<SpaceId, string[]> = {
  'exterior-fachada': [
    'Fechado preciso de la construcción y de las modificaciones arquitectónicas.',
    'Evidencia documental de los usos históricos específicos del balcón.',
  ],
  'zaguan-recepcion': [
    'Procedencia, autoría y fecha del retrato.',
    'Inventario y datación de los elementos materiales del zaguán.',
  ],
  'galeria-reliquias': [
    'Autenticación, procedencia e inventario documental del sable atribuido a Belgrano y de las demás piezas en vitrinas.',
    'Autor, fecha y técnica del óleo de la carga montonera.',
  ],
  'dormitorio-historico': [
    'Certificación documental de la pertenencia histórica de las camas y de la identidad del compatriota Avilés.',
    'Uso histórico exacto del ambiente en distintas épocas de la casa.',
  ],
  'balcon-mirador': [
    'Evidencia histórica específica sobre el uso del balcón superior como puesto de vigilancia.',
    'Datación de la carpintería y modificaciones del balcón.',
  ],
  'patio-mural': [
    'Autoría, fecha, técnica y encargo del mural tallado en madera (ficha indica relieve contemporáneo).',
    'Datación del molle (edad estimada del "árbol centenario") y del horno de barro.',
  ],
  'jardin-pozo': [
    'Datación, profundidad, construcción y uso histórico documentado del pozo.',
    'Datación de las siluetas folclóricas y antigüedad de la higuera.',
  ],
}

function hotspotFact(spaceId: SpaceId, hotspotId: string): string {
  const space = MOTO_MENDEZ_SPACES.find((s) => s.id === spaceId)
  const h = space?.hotspots.find((item) => item.id === hotspotId)
  if (!h) {
    throw new Error(`No se encontró el hotspot "${hotspotId}" en la sala "${spaceId}" de motoMendezSpaces.ts`)
  }
  return `${h.title} (${h.date}): ${h.description}`
}

const rooms = Object.fromEntries(
  MOTO_MENDEZ_SPACES.map((space) => [
    space.id,
    {
      name: space.name,
      shortName: space.shortName,
      level: space.level,
      status: PENDING_STATUS,
      summary: space.summary,
      facts: [
        `Descripción general del ambiente: ${space.summary}`,
        ...space.hotspots.map((h) => `${h.title} (${h.date}): ${h.description}`),
      ],
      narration: space.guide.cues.map((c) => c.text),
      interpretiveRecreation1820: {
        note: 'Texto del modo "Viajar al pasado". Es una recreación interpretativa del prototipo, NO un hecho documentado. Solo mencionarlo si el visitante pregunta por 1820 o por esa función, aclarando que es una recreación.',
        caption: space.past.caption,
      },
      pendingValidation: [
        ...SPECIFIC_PENDING[space.id],
        'Validación general de las fichas del prototipo con fuentes municipales, archivísticas o académicas antes de difusión institucional.',
      ],
    },
  ]),
)

const knowledge = {
  project: 'Huella Chapaca – Casa del Moto Méndez, San Lorenzo, Tarija, Bolivia',
  language: 'es',
  editorialRules: [
    'Responder en español claro, cálido y profesional, como guía turística del recorrido.',
    'Usar únicamente los datos incluidos en esta base de conocimiento (contexto general y ficha de sala) para afirmar hechos históricos concretos.',
    'No inventar fechas, citas, personajes, horarios, precios, usos de habitaciones, objetos ni episodios históricos.',
    'Si la información no está documentada aquí, decirlo con naturalidad y ofrecer explicar otro elemento documentado.',
    'Distinguir entre descripción del recorrido, tradición oral atribuida, recreación interpretativa de 1820 y contenido pendiente de validación patrimonial.',
    'Respuestas breves para visitantes: normalmente entre 2 y 5 frases, en texto plano sin markdown.',
  ],
  generalTopics: {
    status: PENDING_STATUS,
    biografiaMotoMendez: [
      hotspotFact('exterior-fachada', 'cartel-libertadores'),
      hotspotFact('zaguan-recepcion', 'retrato-mendez'),
      hotspotFact('dormitorio-historico', 'cama-moto'),
    ],
    independenciaYTarija: [
      hotspotFact('zaguan-recepcion', 'la-tablada'),
      hotspotFact('galeria-reliquias', 'carga-montonera'),
      hotspotFact('galeria-reliquias', 'sable-belgrano'),
    ],
    sanLorenzoYCulturaChapaca: [
      hotspotFact('balcon-mirador', 'vista-san-lorenzo'),
      hotspotFact('jardin-pozo', 'siluetas-chapacas'),
      hotspotFact('patio-mural', 'horno-barro'),
      hotspotFact('jardin-pozo', 'higuera'),
      'Lema turístico del proyecto: «San Lorenzo te conquista»; San Lorenzo está en el corazón del valle de Tarija, Bolivia.',
    ],
    datosPracticosNoDocumentados:
      'No están documentados en esta base los horarios de apertura, precios de entrada, teléfonos, dirección postal exacta ni servicios (parqueadero, baños, visitas guiadas presenciales). Ante preguntas sobre esos temas, no inventes datos: indica amablemente que no están disponibles en el recorrido virtual y sugiere consultarlos con la municipalidad de San Lorenzo o la oficina local de turismo.',
  },
  roomsOverview: MOTO_MENDEZ_SPACES.map((s) => ({
    order: s.order,
    id: s.id,
    name: s.name,
    shortName: s.shortName,
    level: s.level,
    summary: s.summary,
  })),
  rooms,
}

const target = new URL('../src/data/knowledge.json', import.meta.url)
await writeFile(target, `${JSON.stringify(knowledge, null, 2)}\n`, 'utf8')
console.log(`[sync-knowledge] knowledge.json actualizado con ${MOTO_MENDEZ_SPACES.length} salas desde motoMendezSpaces.ts`)
