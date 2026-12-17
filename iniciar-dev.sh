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

pause_on_exit() {
  local code=$?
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

echo "Iniciando servidor local y de red (accesible desde el celular)..."
echo "Presiona Ctrl + C para detenerlo."
echo
npm run dev -- --host --open
