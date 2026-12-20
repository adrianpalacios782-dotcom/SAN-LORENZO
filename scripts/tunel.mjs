#!/usr/bin/env node
/**
 * Túnel público para compartir el proyecto mientras corre en local.
 *
 * Uso:
 *   node scripts/tunel.mjs --port 5173
 *
 * Intenta primero con Cloudflare Quick Tunnel (cloudflared). Si no está
 * instalado lo descarga a node_modules/.cache/huella-tunel y, si no hay
 * conexión, cae a localtunnel (npx). El enlace se imprime en pantalla y se
 * escribe en node_modules/.cache/huella-tunel/url.txt para que los lanzadores
 * (.sh / .bat) puedan mostrarlo.
 */
import { spawn, spawnSync } from 'node:child_process'
import { chmodSync, existsSync, mkdirSync, rmSync, writeFileSync } from 'node:fs'
import { connect } from 'node:net'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const isWin = process.platform === 'win32'
const root = join(dirname(fileURLToPath(import.meta.url)), '..')
const cacheDir = join(root, 'node_modules', '.cache', 'huella-tunel')
const urlFile = join(cacheDir, 'url.txt')
const pidFile = join(cacheDir, 'tunel.pid')
const binPath = join(cacheDir, isWin ? 'cloudflared.exe' : 'cloudflared')

let port = Number(process.env.TUNEL_PORT || 5173)
for (let i = 2; i < process.argv.length; i += 1) {
  const arg = process.argv[i]
  if (arg === '--port' || arg === '-p') {
    port = Number(process.argv[i + 1])
    i += 1
  } else if (arg === '--help' || arg === '-h') {
    console.log('Uso: node scripts/tunel.mjs --port <puerto>')
    process.exit(0)
  }
}

if (!Number.isInteger(port) || port <= 0 || port > 65535) {
  console.error('[túnel] Puerto inválido:', port)
  process.exit(1)
}

mkdirSync(cacheDir, { recursive: true })
rmSync(urlFile, { force: true })

const log = (msg) => console.log(`[túnel] ${msg}`)

function findCloudflared() {
  const finder = isWin ? 'where' : 'which'
  const probe = spawnSync(finder, ['cloudflared'], { stdio: 'ignore' })
  if (probe.status === 0) return 'cloudflared'
  return existsSync(binPath) ? binPath : null
}

function assetForPlatform() {
  const { platform, arch } = process
  if (platform === 'win32') {
    return arch === 'ia32' ? 'cloudflared-windows-386.exe' : 'cloudflared-windows-amd64.exe'
  }
  if (platform === 'darwin') {
    return arch === 'arm64' ? 'cloudflared-darwin-arm64.tgz' : 'cloudflared-darwin-amd64.tgz'
  }
  if (platform === 'linux') {
    if (arch === 'arm64') return 'cloudflared-linux-arm64'
    if (arch === 'arm') return 'cloudflared-linux-arm'
    return 'cloudflared-linux-amd64'
  }
  return null
}

async function downloadCloudflared() {
  const asset = assetForPlatform()
  if (!asset) return null
  const url = `https://github.com/cloudflare/cloudflared/releases/latest/download/${asset}`
  log(`Descargando cloudflared (${asset})...`)
  try {
    const res = await fetch(url, { redirect: 'follow' })
    if (!res.ok) throw new Error(`HTTP ${res.status}`)
    const buf = Buffer.from(await res.arrayBuffer())
    if (asset.endsWith('.tgz')) {
      const tgz = join(cacheDir, asset)
      writeFileSync(tgz, buf)
      const tar = spawnSync('tar', ['-xzf', tgz, '-C', cacheDir], { stdio: 'ignore' })
      rmSync(tgz, { force: true })
      if (tar.status !== 0) throw new Error('no se pudo extraer el .tgz')
    } else {
      writeFileSync(binPath, buf)
    }
    if (!isWin) chmodSync(binPath, 0o755)
    if (!existsSync(binPath)) throw new Error('binario no encontrado tras la descarga')
    log('cloudflared listo.')
    return binPath
  } catch (err) {
    log(`No se pudo descargar cloudflared (${err.message}).`)
    return null
  }
}

let child = null
let cleaned = false

function cleanup(code = 0) {
  if (cleaned) return
  cleaned = true
  rmSync(urlFile, { force: true })
  rmSync(pidFile, { force: true })
  if (child && child.exitCode === null && child.signalCode === null) {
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
  process.exit(code)
}

function announce(url) {
  writeFileSync(urlFile, `${url}\n`)
  console.log('')
  console.log('============================================================')
  console.log('  ENLACE PÚBLICO PARA COMPARTIR EL PROYECTO')
  console.log(`  ${url}`)
  console.log('  Se cierra automáticamente al detener este script.')
  console.log('============================================================')
  console.log('')
}

async function main() {
  const cloudflared = findCloudflared() || (await downloadCloudflared())

  if (cloudflared) {
    log(`Abriendo túnel de Cloudflare hacia http://localhost:${port} ...`)
    child = spawn(cloudflared, ['tunnel', '--no-autoupdate', '--url', `http://localhost:${port}`], {
      stdio: ['ignore', 'pipe', 'pipe'],
      windowsHide: true,
    })
  } else {
    log('cloudflared no está disponible; usando localtunnel (npx)...')
    child = spawn(isWin ? 'npx.cmd' : 'npx', ['--yes', 'localtunnel', '--port', String(port)], {
      stdio: ['ignore', 'pipe', 'pipe'],
      shell: isWin,
      windowsHide: true,
    })
  }

  writeFileSync(pidFile, `${process.pid}\n`)

  const patterns = [
    /https:\/\/[a-z0-9-]+\.trycloudflare\.com/i,
    /https:\/\/[a-z0-9-]+\.loca\.lt/i,
  ]
  let tail = ''
  let announced = false

  const onData = (chunk) => {
    const text = chunk.toString()
    process.stdout.write(text)
    if (announced) return
    tail = (tail + text).slice(-8000)
    for (const re of patterns) {
      const match = tail.match(re)
      if (match) {
        announced = true
        announce(match[0])
        break
      }
    }
  }

  child.stdout?.on('data', onData)
  child.stderr?.on('data', onData)

  child.on('error', (err) => {
    console.error(`[túnel] No se pudo iniciar el túnel: ${err.message}`)
    cleanup(1)
  })

  child.on('exit', (code, signal) => {
    if (cleaned) return
    if (signal) console.error(`[túnel] El túnel terminó (${signal}).`)
    else if (code !== 0) console.error(`[túnel] El túnel terminó con código ${code}.`)
    cleanup(code ?? 1)
  })

  const urlTimer = setTimeout(() => {
    if (announced) return
    console.error('[túnel] No se obtuvo un enlace público a tiempo (¿hay conexión a internet?).')
    cleanup(1)
  }, 30000)
  urlTimer.unref()

  // Si el lanzador que nos creó desaparece, cerrar el túnel.
  const parent = Number(process.env.TUNEL_PADRE_PID || process.ppid)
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

  // Si el servidor local deja de responder, el túnel ya no sirve: cerrarlo.
  const probePort = () =>
    new Promise((resolve) => {
      const socket = connect({ host: '127.0.0.1', port })
      const done = (ok) => {
        socket.destroy()
        resolve(ok)
      }
      socket.setTimeout(1500, () => done(false))
      socket.once('connect', () => done(true))
      socket.once('error', () => done(false))
    })
  const startedAt = Date.now()
  let sawServer = false
  let lastOk = startedAt
  const heartbeat = setInterval(async () => {
    if (await probePort()) {
      sawServer = true
      lastOk = Date.now()
      return
    }
    const limit = sawServer ? 15000 : 60000
    if (Date.now() - Math.max(lastOk, startedAt) > limit) {
      console.error('[túnel] El servidor local no responde; cerrando el túnel.')
      cleanup(0)
    }
  }, 5000)
  heartbeat.unref()

  process.on('SIGINT', () => cleanup(0))
  process.on('SIGTERM', () => cleanup(0))
  process.on('SIGHUP', () => cleanup(0))
}

main().catch((err) => {
  console.error(`[túnel] Error inesperado: ${err?.message ?? err}`)
  cleanup(1)
})
