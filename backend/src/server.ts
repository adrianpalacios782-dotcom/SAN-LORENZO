import express, { type NextFunction, type Request, type Response } from 'express'
import cors from 'cors'
import helmet from 'helmet'
import { env } from './config/env.js'
import { guideRouter, guideHealthHandler } from './routes/guide.js'

const app = express()
app.disable('x-powered-by')
app.use(helmet())
app.use(
  cors({
    origin(origin, callback) {
      // Permite herramientas locales sin Origin (curl/Postman) y los orígenes configurados.
      if (!origin || env.frontendOrigins.includes('*') || env.frontendOrigins.includes(origin)) {
        callback(null, true)
        return
      }
      callback(new Error('CORS_ORIGIN_NOT_ALLOWED'))
    },
    methods: ['GET', 'POST'],
    allowedHeaders: ['Content-Type'],
  }),
)
app.use(express.json({ limit: '32kb' }))

app.get('/health', guideHealthHandler)
app.use('/api/guide', guideRouter)

// Manejo de errores en JSON (CORS rechazado o body JSON malformado), nunca HTML.
app.use((err: unknown, _req: Request, res: Response, next: NextFunction) => {
  if (res.headersSent) {
    next(err)
    return
  }
  const message = err instanceof Error ? err.message : ''
  if (message === 'CORS_ORIGIN_NOT_ALLOWED') {
    res.status(403).json({ error: 'CORS_ORIGIN_NOT_ALLOWED', message: 'Origen no permitido por CORS.' })
    return
  }
  if (message) {
    res.status(400).json({ error: 'INVALID_JSON', message: 'El cuerpo de la solicitud no es JSON válido.' })
    return
  }
  next(err)
})

app.use((_req, res) => {
  res.status(404).json({ error: 'NOT_FOUND', message: 'Ruta no encontrada.' })
})

app.listen(env.port, () => {
  console.log(`Huella Chapaca Guide API escuchando en http://localhost:${env.port}`)
  console.log(`Orígenes frontend permitidos (llamada directa): ${env.frontendOrigins.join(', ')}`)
  console.log(`Proveedor IA: Groq (${env.groqModel}); clave configurada: ${Boolean(env.groqApiKey)}`)
})
