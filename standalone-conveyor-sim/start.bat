@echo off
title Standalone Conveyor Simulation & ESP32-CAM Bridge
cd /d "%~dp0"

echo ===================================================================
echo   LAUNCHING STANDALONE CONVEYOR SIMULATION & ESP32 BRIDGE
echo ===================================================================
echo.

netstat -ano | findstr :5000 | findstr LISTENING >nul
if %errorlevel% equ 0 (
    echo [OK] Bridge server is already running on port 5000!
    echo Opening simulation in your browser...
    start http://127.0.0.1:5000
    goto :done
)

echo Opening browser and starting Python Bridge on port 5000...
start "" http://127.0.0.1:5000
python bridge.py

:done
pause
