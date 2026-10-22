@echo off
REM Start Both SIP Backend and Frontend Servers
title SIP Platform - Full Stack Launcher
echo ========================================================
echo   Spectroscopic Intelligence Platform (DeepSpectrum)
echo   Starting Backend (Port 3000) and Frontend (Port 8000)...
echo ========================================================
echo.

start "SIP Backend (Port 3000)" cmd /k "cd /d %~dp0backend && node server.js"
timeout /t 2 /nobreak >nul
start "SIP Frontend (Port 8000)" cmd /k "cd /d %~dp0 && python start-server.py"

echo.
echo Both servers started!
echo Frontend: http://localhost:8000
echo Backend:  http://localhost:3000
echo.
