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

set "PUERTO=5173"
if defined TUNEL_PORT set "PUERTO=%TUNEL_PORT%"
set "TUNEL_DIR=node_modules\.cache\huella-tunel"
set "TUNEL_URL_FILE=%TUNEL_DIR%\url.txt"
set "TUNEL_PID_FILE=%TUNEL_DIR%\tunel.pid"
set "BACKEND_PORT=8787"
set "BACKEND_PID_FILE=%TUNEL_DIR%\backend-%PUERTO%.pid"
set "BACKEND_LOG=%TUNEL_DIR%\backend-%PUERTO%.log"

if not "%CHAT_BACKEND%"=="0" (
  if not exist "%TUNEL_DIR%" mkdir "%TUNEL_DIR%" >nul 2>nul
  del /q "%BACKEND_PID_FILE%" >nul 2>nul
  echo Iniciando backend de la guía conversacional ^(puerto %BACKEND_PORT%^)...
  set "CHAT_PID_FILE=%BACKEND_PID_FILE%"
  start "Backend Guia Huella Chapaca" /min cmd /c "node scripts\chat-backend.mjs --port %BACKEND_PORT% --watch-port %PUERTO% > %BACKEND_LOG% 2>&1"
) else (
  echo Backend de la guía conversacional desactivado ^(CHAT_BACKEND=0^).
  echo.
)

if not exist "scripts\tunel.mjs" (
  echo [ERROR] Falta el archivo scripts\tunel.mjs.
  pause
  exit /b 1
)

set "ENLACE="
if "%TUNEL%"=="0" (
  echo Túnel desactivado ^(TUNEL=0^).
  echo.
) else (
  if not exist "%TUNEL_DIR%" mkdir "%TUNEL_DIR%" >nul 2>nul
  del /q "%TUNEL_URL_FILE%" >nul 2>nul
  echo Generando enlace público para compartir ^(túnel^)...
  start "Tunel Huella Chapaca" /min cmd /c "node scripts\tunel.mjs --port %PUERTO%"
  for /l %%i in (1,1,40) do (
    if not exist "%TUNEL_URL_FILE%" timeout /t 1 /nobreak >nul
    if not defined ENLACE if exist "%TUNEL_URL_FILE%" set /p ENLACE=<"%TUNEL_URL_FILE%"
  )
)

if defined ENLACE (
  echo Enlace público ^(compártelo^): %ENLACE%
  echo.
) else if not "%TUNEL%"=="0" (
  echo [AVISO] No se pudo generar el enlace público ^(revisa la conexión a internet^).
  echo         El servidor local y de red sigue funcionando igual.
  echo.
)

echo Iniciando servidor local y de red (accesible desde el celular)...
echo Presiona Ctrl + C para detenerlo (también se cierran el backend y el túnel).
echo.
call npm run dev -- --host --port %PUERTO% --strictPort --open
set "CODIGO=%errorlevel%"

set "BACKEND_PID="
if exist "%BACKEND_PID_FILE%" set /p BACKEND_PID=<"%BACKEND_PID_FILE%"
if defined BACKEND_PID taskkill /PID %BACKEND_PID% /T /F >nul 2>nul

set "TUNEL_PID="
if exist "%TUNEL_PID_FILE%" set /p TUNEL_PID=<"%TUNEL_PID_FILE%"
if defined TUNEL_PID taskkill /PID %TUNEL_PID% /T /F >nul 2>nul

if not "%CODIGO%"=="0" (
  echo.
  echo [ERROR] El servidor se detuvo con errores.
  pause
)
