@echo off
rem Start the MonthlyReport dashboard (http://localhost:3000)
cd /d "%~dp0"

where node >nul 2>nul
if errorlevel 1 (
    echo Node.js was not found in PATH. Install it from https://nodejs.org
    pause
    exit /b 1
)

if not exist node_modules (
    echo Installing dependencies...
    call npm install || (pause & exit /b 1)
)

rem Open the browser after a short delay so the server has time to start
start "" /b cmd /c "timeout /t 2 /nobreak >nul & start http://localhost:3000"
node app.js
pause
