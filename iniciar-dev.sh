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
  detener_tunel
  echo
  if [ "$code" -ne 0 ]; then
    echo "[ERROR] El script terminó con código $code."
  fi
  if [ -t 0 ]; then
    read -r -p "Presiona Enter para cerrar..." _ || true
  elif [ -e /dev/tty ]; then
    read -r -p "Presiona Enter para cerrar..." _ < /dev/tty || true
  else
    sleep 15
  fi
}
trap pause_on_exit EXIT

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

if [ "${TUNEL:-1}" != "0" ]; then
  echo "Generando enlace público para compartir (túnel)..."
  iniciar_tunel || true
else
  echo "Túnel desactivado (TUNEL=0)."
  echo
fi

echo "Iniciando servidor local y de red (accesible desde el celular)..."
echo "Presiona Ctrl + C para detenerlo (el túnel también se cierra)."
echo
npm run dev -- --host --port "$PUERTO" --strictPort --open
