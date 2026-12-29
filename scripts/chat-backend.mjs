#!/usr/bin/env node
/**
 * Supervisor del backend de la guía conversacional (Express + Groq en backend/).
 *
 * Uso:
 *   node scripts/chat-backend.mjs [--port 8787] [--watch-port 5173]
 *
 * Pensado para ser lanzado por iniciar-dev.sh / iniciar-dev.bat junto a Vite:
 *   - Si el puerto ya tiene un servidor escuchando, lo reutiliza y sale sin tocarlo.
 *   - Crea backend/.env desde .env.example si falta e instala deps si faltan.
 *   - Ejecuta src/server.ts con Node + loader de tsx en el mismo proceso (sin tsx watch),
 *     así termina al instante cuando se cierra este supervisor.
 *   - Escribe su PID en CHAT_PID_FILE (por defecto node_modules/.cache/huella-tunel/backend.pid)
 *     solo cuando inicia el servidor, para que el lanzador pueda detenerlo (taskkill /T /F en Windows).
 *   - Con --watch-port se cierra solo si el servidor de Vite deja de responder
 *     (cubre Ctrl+C con "Terminate batch job" en Windows o cierre de terminal).
 */
import { spawn, spawnSync } from 'node:child_process'
import { copyFileSync, existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { connect } from 'node:net'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const isWin = process.platform === 'win32'
const root = join(dirname(fileURLToPath(import.meta.url)), '..')
const backendDir = join(root, 'backend')
const cacheDir = join(root, 'node_modules', '.cache', 'huella-tunel')
// Cada lanzador pasa su propio CHAT_PID_FILE (p. ej. backend-5173.pid) para no pisar
// ni borrar el PID de otra instancia cuando reutilizan el mismo puerto 8787.
const pidFile = process.env.CHAT_PID_FILE ? resolve(process.env.CHAT_PID_FILE) : join(cacheDir, 'backend.pid')

function readArg(flag, fallback) {
  const i = process.argv.indexOf(flag)
  if (i !== -1 && process.argv[i + 1]) return process.argv[i + 1]
  return fallback
}

const port = Number(readArg('--port', '8787')) || 8787
const watchPort = Number(readArg('--watch-port', '')) || 0

function log(message) {
  console.log(`[chat-backend] ${message}`)
}

function probeTcp(targetPort) {
  return new Promise((resolve) => {
    const socket = connect({ host: '127.0.0.1', port: targetPort })
    const done = (ok) => {
      socket.destroy()
      resolve(ok)
    }
    socket.setTimeout(1500, () => done(false))
    socket.once('connect', () => done(true))
    socket.once('error', () => done(false))
  })
}

async function fetchHealth() {
  try {
    const res = await fetch(`http://127.0.0.1:${port}/health`, {
      signal: AbortSignal.timeout(2000),
    })
    if (!res.ok) return null
    return await res.json()
  } catch {
    return null
  }
}

function envFileHasGroqKey() {
  if (process.env.GROQ_API_KEY && process.env.GROQ_API_KEY.trim()) return true
  try {
    const text = readFileSync(join(backendDir, '.env'), 'utf8')
    for (const rawLine of text.split(/\r?\n/)) {
      const line = rawLine.trim()
      if (!line || line.startsWith('#')) continue
      const match = line.match(/^GROQ_API_KEY\s*=\s*(.*)$/)
      if (match) {
        const value = match[1].trim().replace(/^(['"])(.*)\1$/, '$2')
        return value.length > 0
      }
    }
  } catch {
    /* sin archivo legible */
  }
  return false
}

let child = null
let cleaned = false

function killChildTree() {
  if (!child || child.exitCode !== null || child.signalCode !== null) return
  if (isWin) {
    spawnSync('taskkill', ['/PID', String(child.pid), '/T', '/F'], { stdio: 'ignore' })
    return
  }
  try {
    child.kill('SIGTERM')
  } catch {
    /* ignorado */
  }
  setTimeout(() => {
    try {
      child.kill('SIGKILL')
    } catch {
      /* ignorado */
    }
  }, 2000).unref()
}

function cleanup(code = 0) {
  if (cleaned) return
  cleaned = true
  killChildTree()
  try {
    const recorded = Number(readFileSync(pidFile, 'utf8').trim())
    if (recorded === process.pid) rmSync(pidFile, { force: true })
  } catch {
    /* ignorado */
  }
  process.exit(code)
}

async function main() {
  if (process.env.CHAT_BACKEND === '0') {
    log('Backend desactivado con CHAT_BACKEND=0.')
    process.exit(0)
  }

  mkdirSync(cacheDir, { recursive: true })

  if (await probeTcp(port)) {
    const existing = await fetchHealth()
    if (existing?.service === 'huella-chapaca-guide-api') {
      log(`Ya hay una instancia de la guía en http://localhost:${port}; se reutiliza (aiConfigured: ${existing.aiConfigured}).`)
    } else {
      log(`[AVISO] El puerto ${port} ya está ocupado por otro programa; no se inicia el backend de la guía.`)
    }
    process.exit(0)
  }

  if (!existsSync(join(backendDir, 'package.json'))) {
    log(`[ERROR] No se encontró backend/package.json en ${backendDir}.`)
    process.exit(1)
  }

  if (!existsSync(join(backendDir, '.env'))) {
    const example = join(backendDir, '.env.example')
    if (existsSync(example)) {
      copyFileSync(example, join(backendDir, '.env'))
      log('Creado backend/.env desde backend/.env.example.')
    }
  }

  const requireFromBackend = createRequire(join(backendDir, 'package.json'))
  let tsxLoader = ''
  try {
    tsxLoader = requireFromBackend.resolve('tsx')
  } catch {
    /* aún sin instalar */
  }

  if (!tsxLoader || !existsSync(tsxLoader)) {
    log('Instalando dependencias del backend (npm install en backend/)...')
    const npmCmd = isWin ? 'npm.cmd' : 'npm'
    const result = spawnSync(npmCmd, ['install', '--no-audit', '--no-fund'], {
      cwd: backendDir,
      stdio: 'inherit',
      shell: isWin,
    })
    if (result.status !== 0) {
      log('[ERROR] Falló la instalación de dependencias en backend/.')
      process.exit(result.status || 1)
    }
    tsxLoader = requireFromBackend.resolve('tsx')
  }

  if (!envFileHasGroqKey()) {
    log('AVISO: falta GROQ_API_KEY en backend/.env. El chat abrirá, pero no responderá IA hasta que pegues tu clave y reinicies.')
  }

  log(`Iniciando API de la guía en http://localhost:${port} ...`)
  child = spawn(process.execPath, ['--import', tsxLoader, 'src/server.ts'], {
    cwd: backendDir,
    env: { ...process.env, PORT: String(port) },
    stdio: ['ignore', 'pipe', 'pipe'],
    windowsHide: true,
  })

  writeFileSync(pidFile, `${process.pid}\n`)

  child.stdout?.on('data', (chunk) => process.stdout.write(chunk))
  child.stderr?.on('data', (chunk) => process.stderr.write(chunk))

  child.on('error', (err) => {
    log(`[ERROR] No se pudo iniciar el backend: ${err.message}`)
    cleanup(1)
  })

  child.on('exit', (code, signal) => {
    if (cleaned) return
    if (signal) log(`El backend terminó por señal ${signal}.`)
    else if (code !== 0) log(`[ERROR] El backend terminó con código ${code}. Revisa el mensaje anterior.`)
    cleanup(code ?? 1)
  })

  // Avisar en cuanto el endpoint de salud responda.
  const healthTimer = setInterval(async () => {
    if (cleaned) {
      clearInterval(healthTimer)
      return
    }
    const health = await fetchHealth()
    if (health?.status === 'ok') {
      clearInterval(healthTimer)
      log(`API lista en http://localhost:${port} (aiConfigured: ${Boolean(health.aiConfigured)}).`)
    }
  }, 600)
  healthTimer.unref()

  process.on('SIGINT', () => cleanup(0))
  process.on('SIGTERM', () => cleanup(0))
  process.on('SIGHUP', () => cleanup(0))

  // Si el lanzador padre muere, cerrar también el backend.
  const parent = Number(process.env.CHAT_PADRE_PID || process.ppid)
  const parentAlive = () => {
    if (!Number.isInteger(parent) || parent <= 1) return true
    if (process.platform === 'linux') return existsSync(`/proc/${parent}`)
    try {
      process.kill(parent, 0)
      return true
    } catch {
      return false
    }
  }
  const parentTimer = setInterval(() => {
    if (!parentAlive()) cleanup(0)
  }, 5000)
  parentTimer.unref()

  // Si se indicó el puerto de Vite (--watch-port), cerrarse cuando Vite deje de responder.
  if (watchPort > 0) {
    const startedAt = Date.now()
    let sawServer = false
    let lastOk = startedAt
    const heartbeat = setInterval(async () => {
      if (await probeTcp(watchPort)) {
        sawServer = true
        lastOk = Date.now()
        return
      }
      const limit = sawServer ? 15000 : 90000
      if (Date.now() - Math.max(lastOk, startedAt) > limit) {
        log(`El servidor de Vite (puerto ${watchPort}) dejó de responder; cerrando el backend.`)
        cleanup(0)
      }
    }, 4000)
    heartbeat.unref()
  }
}

main().catch((err) => {
  log(`[ERROR] ${err instanceof Error ? err.message : String(err)}`)
  cleanup(1)
})
