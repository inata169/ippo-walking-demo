@echo off
cd /d "%~dp0"
where py >nul 2>nul
if errorlevel 1 goto usepython
py -3 start-review-v07.py
goto finished
:usepython
python start-review-v07.py
:finished
pause
