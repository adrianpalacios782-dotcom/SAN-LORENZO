@echo off
chcp 65001 >nul
setlocal
cd /d "%~dp0"

title Huella Chapaca - Casa del Moto Méndez (Desarrollo)
echo ============================================================
echo   HUELLA CHAPACA · Casa del Moto Méndez (3D / VR)
echo   "San Lorenzo te conquista"
echo ============================================================
echo.

where npm >nul 2>nul
if errorlevel 1 (
  echo [ERROR] No se encontró Node.js / npm en el sistema.
  echo Descárgalo desde https://nodejs.org/ y vuelve a intentarlo.
  pause
  exit /b 1
)

if not exist "node_modules" (
  echo Instalando dependencias por primera vez...
  call npm install
  if errorlevel 1 (
    echo [ERROR] Falló la instalación de dependencias.
    pause
    exit /b 1
  )
)

echo Iniciando servidor local y de red (accesible desde el celular)...
echo Presiona Ctrl + C para detenerlo.
echo.
call npm run dev -- --host --open

if errorlevel 1 (
  echo.
  echo [ERROR] El servidor se detuvo con errores.
  pause
)
