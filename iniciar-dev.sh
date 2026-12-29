#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")"
export PATH="$HOME/.npm-global/bin:$HOME/.local/bin:/usr/local/bin:/usr/bin:/bin:$PATH"

# Si se ejecuta con doble clic (sin terminal), reabrir en una terminal para ver logs/errores.
if [ ! -t 0 ] && [ -z "${RUNNING_IN_TERMINAL:-}" ]; then
  script_path="$(cd "$(dirname "$0")" && pwd)/$(basename "$0")"
  for term in x-terminal-emulator gnome-terminal kgx xfce4-terminal konsole mate-terminal lxterminal tilix alacritty kitty xterm; do
    if command -v "$term" >/dev/null 2>&1; then
      case "$term" in
        gnome-terminal|mate-terminal|tilix)
          exec "$term" -- bash -lc "RUNNING_IN_TERMINAL=1 '$script_path'; exec bash -lc 'echo; read -r -p \"Presiona Enter para cerrar...\" _'" ;;
        konsole)
          exec "$term" -e bash -lc "RUNNING_IN_TERMINAL=1 '$script_path'; echo; read -r -p 'Presiona Enter para cerrar...' _" ;;
        xfce4-terminal)
          exec "$term" -e "bash -lc \"RUNNING_IN_TERMINAL=1 '$script_path'; echo; read -r -p 'Presiona Enter para cerrar...' _\"" ;;
        *)
          exec "$term" -e bash -lc "RUNNING_IN_TERMINAL=1 '$script_path'; echo; read -r -p 'Presiona Enter para cerrar...' _" ;;
      esac
    fi
  done
fi

PUERTO="${TUNEL_PORT:-5173}"
TUNEL_DIR="node_modules/.cache/huella-tunel"
TUNEL_LOG="$TUNEL_DIR/tunel.log"
TUNEL_URL_FILE="$TUNEL_DIR/url.txt"
TUNEL_PID=""
BACKEND_PORT="8787"
BACKEND_LOG="$TUNEL_DIR/backend-$PUERTO.log"
BACKEND_PID_FILE="$TUNEL_DIR/backend-$PUERTO.pid"
BACKEND_PID=""

detener_backend() {
  # chat-backend.mjs guarda su PID en BACKEND_PID_FILE solo si inició el servidor; si reutilizó uno existente, no lo toca.
  local bpid=""
  if [ -f "$BACKEND_PID_FILE" ]; then
    bpid="$(head -n 1 "$BACKEND_PID_FILE" 2>/dev/null || true)"
  fi
  if [ -z "$bpid" ] && [ -n "$BACKEND_PID" ]; then
    bpid="$BACKEND_PID"
  fi
  if [ -n "$bpid" ] && kill -0 "$bpid" 2>/dev/null; then
    kill "$bpid" 2>/dev/null || true
    local i
    for i in 1 2 3 4 5 6; do
      kill -0 "$bpid" 2>/dev/null || break
      sleep 0.5
    done
    kill -9 "$bpid" 2>/dev/null || true
  fi
  rm -f "$BACKEND_PID_FILE"
  BACKEND_PID=""
}

iniciar_backend() {
  if [ ! -d "backend" ]; then
    echo "[AVISO] No existe la carpeta backend/; la guía conversacional quedará sin servidor."
    echo
    return 0
  fi
  mkdir -p "$TUNEL_DIR"
  rm -f "$BACKEND_PID_FILE"
  : >"$BACKEND_LOG"
  CHAT_PADRE_PID="$$" CHAT_PID_FILE="$BACKEND_PID_FILE" node scripts/chat-backend.mjs --port "$BACKEND_PORT" --watch-port "$PUERTO" >"$BACKEND_LOG" 2>&1 &
  BACKEND_PID=$!

  local intento
  for intento in $(seq 1 120); do
    if (exec 3<>"/dev/tcp/127.0.0.1/$BACKEND_PORT") 2>/dev/null; then
      grep '^\[chat-backend\]' "$BACKEND_LOG" || true
      echo
      return 0
    fi
    if ! kill -0 "$BACKEND_PID" 2>/dev/null; then
      break
    fi
    sleep 0.5
  done

  grep '^\[chat-backend\]' "$BACKEND_LOG" || true
  echo "[AVISO] El backend de la guía no respondió en el puerto $BACKEND_PORT."
  echo "        El recorrido 3D y la narración siguen funcionando igual."
  echo "        Detalle en: $BACKEND_LOG"
  echo
  detener_backend
  return 1
}

detener_tunel() {
  if [ -n "$TUNEL_PID" ] && kill -0 "$TUNEL_PID" 2>/dev/null; then
    kill "$TUNEL_PID" 2>/dev/null || true
    wait "$TUNEL_PID" 2>/dev/null || true
  fi
  TUNEL_PID=""
}

iniciar_tunel() {
  mkdir -p "$TUNEL_DIR"
  rm -f "$TUNEL_URL_FILE"
  TUNEL_PADRE_PID="$$" node scripts/tunel.mjs --port "$PUERTO" >"$TUNEL_LOG" 2>&1 &
  TUNEL_PID=$!

  local intento
  for intento in $(seq 1 50); do
    if [ -s "$TUNEL_URL_FILE" ]; then
      ENLACE_PUBLICO="$(head -n 1 "$TUNEL_URL_FILE")"
      echo "Enlace público (compártelo): $ENLACE_PUBLICO"
      echo
      return 0
    fi
    if ! kill -0 "$TUNEL_PID" 2>/dev/null; then
      break
    fi
    sleep 0.5
  done

  echo "[AVISO] No se pudo generar el enlace público (revisa la conexión a internet)."
  echo "        El servidor local y de red sigue funcionando igual."
  echo "        Detalle: $TUNEL_LOG"
  echo
  detener_tunel
  return 1
}

pause_on_exit() {
  local code=$?
  detener_backend
  detener_tunel
  echo
  if [ "$code" -ne 0 ]; then
    echo "[ERROR] El script terminó con código $code."
  fi
  if [ -t 0 ]; then
    read -r -p "Presiona Enter para cerrar..." _ || true
  elif [ -e /dev/tty ]; then
    read -r -p "Presiona Enter para cerrar..." _ < /dev/tty 2>/dev/null || true
  else
    sleep 15
  fi
}
trap pause_on_exit EXIT
trap 'exit 130' INT
trap 'exit 143' TERM

echo "============================================================"
echo "  HUELLA CHAPACA · Casa del Moto Méndez (3D / VR)"
echo "  \"San Lorenzo te conquista\""
echo "============================================================"
echo

if ! command -v npm >/dev/null 2>&1; then
  echo "[ERROR] No se encontró Node.js / npm en el sistema."
  echo "Descárgalo desde https://nodejs.org/ y vuelve a intentarlo."
  exit 1
fi

if [ ! -d "node_modules" ]; then
  echo "Instalando dependencias por primera vez..."
  if command -v pnpm >/dev/null 2>&1; then
    pnpm install
  elif command -v corepack >/dev/null 2>&1; then
    corepack pnpm install || npm install
  else
    npm install
  fi
fi

# Asegurar permisos de ejecución de binarios (p. ej. si node_modules se copió desde Windows)
if [ -d "node_modules/.bin" ]; then
  chmod -f +x node_modules/.bin/* 2>/dev/null || true
fi

puerto_ocupado() {
  (exec 3<>"/dev/tcp/127.0.0.1/$PUERTO") 2>/dev/null
}

if puerto_ocupado; then
  echo "[ERROR] El puerto $PUERTO ya está en uso."
  echo "        Cierra el proceso que lo ocupa o usa otro puerto:"
  echo "        TUNEL_PORT=5174 ./iniciar-dev.sh"
  exit 1
fi

if [ "${CHAT_BACKEND:-1}" != "0" ]; then
  iniciar_backend || true
else
  echo "Backend de la guía conversacional desactivado (CHAT_BACKEND=0)."
  echo
fi

if [ "${TUNEL:-1}" != "0" ]; then
  echo "Generando enlace público para compartir (túnel)..."
  iniciar_tunel || true
else
  echo "Túnel desactivado (TUNEL=0)."
  echo
fi

echo "Iniciando servidor local y de red (accesible desde el celular)..."
echo "Presiona Ctrl + C para detenerlo (también se cierran el backend y el túnel)."
echo
npm run dev -- --host --port "$PUERTO" --strictPort --open
