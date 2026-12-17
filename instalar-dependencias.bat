@echo off
chcp 65001 >nul
setlocal
cd /d "%~dp0"

title Huella Chapaca - Instalar Dependencias
echo ============================================================
echo   Instalando dependencias · Casa del Moto Méndez
echo ============================================================
echo.

where npm >nul 2>nul
if errorlevel 1 (
  echo [ERROR] No se encontró Node.js / npm en el sistema.
  echo Descárgalo desde https://nodejs.org/
  pause
  exit /b 1
)

call npm install
if errorlevel 1 (
  echo.
  echo [ERROR] Ocurrió un error al instalar las dependencias.
  pause
  exit /b 1
)

echo.
echo [OK] Dependencias instaladas correctamente.
pause
