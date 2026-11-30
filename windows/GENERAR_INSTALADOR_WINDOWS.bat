@echo off
setlocal
cd /d "%~dp0"
if not exist "package.json" cd /d "%~dp0\.."
title DistriCal - Generador de Instalador para Windows (.exe)

echo ============================================================
echo   DistriCal - Generador de Instalador Windows (.exe)
echo   Desarrollado por Lucio Pastor Cabrera Olmedo
echo ============================================================
echo.

where node >nul 2>nul
if errorlevel 1 (
  echo [ERROR] No se encontro Node.js instalado en esta PC.
  echo Descargue e instale Node.js LTS desde:
  echo   https://nodejs.org
  echo Luego vuelva a ejecutar este archivo.
  pause
  exit /b 1
)

for /f "tokens=*" %%v in ('node -v') do set NODE_VER=%%v
echo [OK] Node.js detectado: %NODE_VER%
echo.

if exist "build-windows.log" del /f /q "build-windows.log" >nul 2>nul

echo [1/2] Instalando paquetes de escritorio (sin compilacion C++)...
call npm install --no-audit --no-fund > "build-windows.log" 2>&1
if errorlevel 1 (
  echo [ERROR] Fallo la descarga de paquetes npm.
  echo Revise el archivo build-windows.log para ver el detalle.
  type "build-windows.log"
  pause
  exit /b 1
)
echo [OK] Dependencias instaladas correctamente.
echo.

echo [2/2] Generando instalador DistriCal-Setup-1.0.0.exe ...
call npx electron-builder --win nsis --config electron-builder.yml >> "build-windows.log" 2>&1
if errorlevel 1 (
  echo [AVISO] Reintentando en modo compatible sin firma de codigo...
  call npx electron-builder --win nsis --config electron-builder.yml -c.win.signAndEditExecutable=false >> "build-windows.log" 2>&1
  if errorlevel 1 (
    echo [ERROR] No se pudo generar el instalador .exe.
    echo Revise el detalle a continuacion o en build-windows.log:
    echo ------------------------------------------------------------
    type "build-windows.log"
    echo ------------------------------------------------------------
    pause
    exit /b 1
  )
)

echo.
echo ============================================================
echo   LISTO! Instalador generado correctamente en "release":
echo   release\DistriCal-Setup-1.0.0.exe
echo ============================================================
if exist "release" start "" "release"
pause
