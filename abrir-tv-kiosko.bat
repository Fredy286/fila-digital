@echo off
title Pantalla TV - Clinica Piedecuesta
echo ============================================================
echo    Pantalla TV - Clinica Piedecuesta (modo kiosko)
echo ============================================================
echo.
echo Este lanzador abre la pantalla TV en pantalla completa con el
echo SONIDO HABILITADO desde el arranque (sin tocar la pantalla).
echo.
echo Pegue la URL de la pantalla TV (panel de administracion,
echo pestana "Pantalla TV" - boton "Copiar URL") y presione Enter:
echo.
set /p URL="URL: "
if "%URL%"=="" (
  echo.
  echo No se ingreso ninguna URL. Cierre y vuelva a intentarlo.
  pause
  exit /b 1
)

set "CHROME=C:\Program Files\Google\Chrome\Application\chrome.exe"
if not exist "%CHROME%" set "CHROME=C:\Program Files (x86)\Google\Chrome\Application\chrome.exe"

if exist "%CHROME%" (
  start "" "%CHROME%" --kiosk --autoplay-policy=no-user-gesture-required --disable-session-crashed-bubble --noerrdialogs "%URL%"
) else (
  rem Sin Chrome instalado: usar Microsoft Edge
  start "" msedge --kiosk "%URL%" --edge-kiosk-type=fullscreen --autoplay-policy=no-user-gesture-required --no-first-run
)

echo.
echo La pantalla TV se abrio en modo kiosko con sonido habilitado.
echo Para salir del modo kiosko presione Alt+F4.
timeout /t 8 >nul
