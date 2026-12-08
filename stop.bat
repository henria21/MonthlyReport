@echo off
rem Stop the MonthlyReport dashboard (whatever is listening on port 3000)
set FOUND=
for /f "tokens=5" %%p in ('netstat -ano ^| findstr /r /c:":3000 .*LISTENING"') do (
    set FOUND=1
    echo Stopping server (PID %%p^)...
    taskkill /PID %%p /F >nul 2>nul
)
if not defined FOUND echo No server is running on port 3000.
pause
