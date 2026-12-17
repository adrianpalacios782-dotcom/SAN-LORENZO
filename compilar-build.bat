@echo off
chcp 65001 >nul
setlocal
cd /d "%~dp0"

title Huella Chapaca - Compilar Producción
echo ============================================================
echo   Compilando Casa del Moto Méndez (TypeScript + Vite)
echo ============================================================
echo.

where npm >nul 2>nul
if errorlevel 1 (
  echo [ERROR] No se encontró Node.js / npm en el sistema.
  pause
  exit /b 1
)

if not exist "node_modules" (
  echo Instalando dependencias...
  call npm install
  if errorlevel 1 (
    pause
    exit /b 1
  )
)

call npm run build
if errorlevel 1 (
  echo.
  echo [ERROR] La compilación falló. Revisa los mensajes anteriores.
  pause
  exit /b 1
)

echo.
echo [OK] Compilación lista en la carpeta "dist\".
pause
