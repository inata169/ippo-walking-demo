@echo off
setlocal
cd /d "%~dp0"
where py >nul 2>nul
if errorlevel 1 goto usepython
py -3 start-review-v08.py
goto finished
:usepython
rem The Windows Store alias may be the only python.exe on PATH.
set "RUNTIME=%USERPROFILE%\.cache\codex-runtimes\codex-primary-runtime\dependencies\python\python.exe"
if not exist "%RUNTIME%" goto standard
for %%P in (python.exe) do set "PYTHON_PATH=%%~$PATH:P"
if defined PYTHON_PATH if /i not "%PYTHON_PATH%"=="%USERPROFILE%\AppData\Local\Microsoft\WindowsApps\python.exe" goto standard
"%RUNTIME%" start-review-v08.py
goto finished
:standard
python start-review-v08.py
:finished
pause
