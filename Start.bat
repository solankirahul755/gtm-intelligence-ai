@echo off
setlocal
cd /d "%~dp0"

where node >nul 2>&1
if errorlevel 1 (
  echo Node.js is required. Install Node.js, then try again.
  pause
  exit /b 1
)

where npm >nul 2>&1
if errorlevel 1 (
  echo npm was not found. Reinstall Node.js with npm included.
  pause
  exit /b 1
)

curl.exe --fail --silent http://localhost:3000/api/health >nul 2>&1
if not errorlevel 1 (
  echo GTM Intelligence AI is already running at http://localhost:3000
  start "" "http://localhost:3000"
  exit /b 0
)

echo Starting GTM Intelligence AI...
start "" powershell -NoProfile -Command "$url = 'http://localhost:3000'; for ($i = 0; $i -lt 60; $i++) { try { $r = Invoke-RestMethod ($url + '/api/health') -TimeoutSec 2; if ($r.status -eq 'ok') { Start-Process $url; exit 0 } } catch {}; Start-Sleep -Seconds 2 }"
npm run build
if errorlevel 1 (
  echo.
  echo The production build failed. Read the message above.
  pause
  exit /b 1
)

npm start

if errorlevel 1 (
  echo.
  echo The server stopped with an error. Read the message above.
  pause
)

endlocal
