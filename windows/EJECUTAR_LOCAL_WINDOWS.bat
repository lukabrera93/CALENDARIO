@echo off
setlocal
cd /d "%~dp0"
if not exist "package.json" cd /d "%~dp0\.."
title DistriCal - Ejecucion Local en Windows

echo ============================================================
echo   DistriCal - Modo Local Rapido en Windows
echo   Desarrollado por Lucio Pastor Cabrera Olmedo
echo ============================================================
echo.

where node >nul 2>nul
if errorlevel 1 (
  echo [ERROR] No se encontro Node.js instalado.
  echo Descargue e instale Node.js LTS desde https://nodejs.org
  pause
  exit /b 1
)

if not exist "node_modules\express" (
  echo Instalando dependencias ligeras por primera vez...
  call npm install --omit=dev --no-audit --no-fund
  if errorlevel 1 (
    pause
    exit /b 1
  )
)

set NODE_ENV=production
set PORT=3000

echo Iniciando servidor DistriCal en http://localhost:3000 ...
start "" cmd /c "timeout /t 2 >nul & start http://localhost:3000"
call npm start
pause
