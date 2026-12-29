import { Router, type RequestHandler } from 'express'
import rateLimit from 'express-rate-limit'
import { z } from 'zod'
import { env } from '../config/env.js'
import { askGroq, type ChatMessage } from '../services/groq.js'
import { getGeneralContext, getKnowledgeRules, getRoomContext } from '../services/knowledge.js'

export const guideRouter = Router()

export const guideHealthHandler: RequestHandler = (_req, res) => {
  res.set('Cache-Control', 'no-store')
  res.json({
    status: 'ok',
    service: 'huella-chapaca-guide-api',
    aiConfigured: Boolean(env.groqApiKey),
  })
}

// Solo las preguntas consumen cupo; /health queda libre para sondeos de estado.
const chatRateLimit = rateLimit({
  windowMs: env.rateLimitWindowMs,
  limit: env.rateLimitMax,
  standardHeaders: 'draft-7',
  legacyHeaders: false,
  message: {
    error: 'RATE_LIMIT',
    message: 'La guía está recibiendo muchas consultas. Espera un momento y vuelve a intentarlo.',
  },
})

guideRouter.get('/health', guideHealthHandler)

// Identificadores oficiales de las siete salas del recorrido 3D.
const SPACE_IDS = [
  'exterior-fachada',
  'zaguan-recepcion',
  'galeria-reliquias',
  'dormitorio-historico',
  'balcon-mirador',
  'patio-mural',
  'jardin-pozo',
] as const

const requestSchema = z.object({
  question: z.string().trim().min(2).max(1200),
  spaceId: z.enum(SPACE_IDS),
  history: z
    .array(
      z.object({
        role: z.enum(['user', 'assistant']),
        content: z.string().max(1200),
      }),
    )
    .max(8)
    .optional()
    .default([]),
})

guideRouter.post('/chat', chatRateLimit, async (req, res) => {
  const parsed = requestSchema.safeParse(req.body)

  if (!parsed.success) {
    const invalidRoom = parsed.error.issues.some((issue) => issue.path[0] === 'spaceId')

    res.status(400).json({
      error: 'INVALID_REQUEST',
      message: invalidRoom
        ? 'La sala indicada no existe. Selecciona una de las siete salas del recorrido.'
        : 'Revisa la pregunta y el historial enviado: la pregunta debe tener entre 2 y 1200 caracteres.',
    })
    return
  }

  const { question, spaceId, history } = parsed.data

  try {
    const answer = await askGroq({
      question,
      spaceId,
      history: history as ChatMessage[],
      roomContext: getRoomContext(spaceId),
      generalContext: getGeneralContext(),
      knowledgeRules: getKnowledgeRules(),
    })

    res.json({
      answer,
      spaceId,
      source: 'groq',
      disclaimer:
        'Respuesta generada a partir del contenido preliminar del recorrido. Su contenido puede estar pendiente de validación patrimonial.',
    })
  } catch (error) {
    const code = error instanceof Error ? error.message : 'UNKNOWN_ERROR'

    if (code === 'GROQ_API_KEY_MISSING') {
      res.status(503).json({
        error: code,
        message: 'La guía conversacional todavía no está configurada en el servidor.',
      })
      return
    }

    if (code === 'AI_RATE_LIMIT') {
      res.status(429).json({
        error: code,
        message: 'La guía alcanzó temporalmente el límite de consultas. Intenta nuevamente en un momento.',
      })
      return
    }

    console.error('[Guide API]', code)

    res.status(502).json({
      error: 'AI_UNAVAILABLE',
      message: 'La guía inteligente no está disponible en este momento. Puedes continuar explorando el recorrido y su narración.',
    })
  }
})
