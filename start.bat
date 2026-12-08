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

rem Stop any server already running on port 3000 so .env changes are picked up
for /f "tokens=5" %%p in ('netstat -ano ^| findstr /r /c:":3000 .*LISTENING"') do (
    echo Stopping previous server (PID %%p^)...
    taskkill /PID %%p /F >nul 2>nul
)

rem Open the browser after a short delay so the server has time to start
start "" /b cmd /c "timeout /t 2 /nobreak >nul & start http://localhost:3000"
node app.js
pause
