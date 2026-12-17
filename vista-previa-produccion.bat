@echo off
chcp 65001 >nul
setlocal
cd /d "%~dp0"

title Huella Chapaca - Vista Previa Producción
echo ============================================================
echo   Vista Previa de Producción · Casa del Moto Méndez
echo ============================================================
echo.

where npm >nul 2>nul
if errorlevel 1 (
  echo [ERROR] No se encontró Node.js / npm en el sistema.
  pause
  exit /b 1
)

if not exist "dist\index.html" (
  echo No existe la carpeta "dist". Compilando primero...
  call npm run build
  if errorlevel 1 (
    pause
    exit /b 1
  )
)

echo Abriendo vista previa de producción en PC y red local...
echo Presiona Ctrl + C para detenerlo.
echo.
call npm run preview -- --host --open

if errorlevel 1 (
  echo.
  echo [ERROR] No se pudo iniciar la vista previa.
  pause
)
