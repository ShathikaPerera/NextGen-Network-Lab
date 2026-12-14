@echo off
setlocal
cd /d "%~dp0"
set "LAB_PYTHON=python"
if exist ".venv\Scripts\python.exe" set "LAB_PYTHON=.venv\Scripts\python.exe"
"%LAB_PYTHON%" --version >nul 2>&1
if errorlevel 1 (
 echo Install Python 3.11 or later and enable Add Python to PATH.
 pause
 exit /b 1
)
echo Open http://127.0.0.1:8765 in your browser once the dashboard is ready.
echo Press Ctrl+C in this window to stop the dashboard.
"%LAB_PYTHON%" -m lab.dashboard --key "%USERPROFILE%\.ssh\nextgen_lab_ed25519"
pause
