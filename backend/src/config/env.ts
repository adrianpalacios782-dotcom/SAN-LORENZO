import 'dotenv/config'

function numberFromEnv(value: string | undefined, fallback: number): number {
  const parsed = Number(value)
  return Number.isFinite(parsed) && parsed > 0 ? parsed : fallback
}

export const env = {
  port: numberFromEnv(process.env.PORT, 8787),
  nodeEnv: process.env.NODE_ENV ?? 'development',
  frontendOrigins: (process.env.FRONTEND_ORIGIN ?? 'http://localhost:5173')
    .split(',').map((item) => item.trim()).filter(Boolean),
  groqApiKey: process.env.GROQ_API_KEY ?? '',
  groqModel: process.env.GROQ_MODEL ?? 'openai/gpt-oss-20b',
  rateLimitWindowMs: numberFromEnv(process.env.RATE_LIMIT_WINDOW_MS, 60_000),
  rateLimitMax: numberFromEnv(process.env.RATE_LIMIT_MAX, 15),
}
