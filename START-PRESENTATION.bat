@echo off
setlocal
pushd "%~dp0" || exit /b 1
where py.exe >nul 2>&1
if errorlevel 1 (
  echo Python launcher missing. Install Python 3.14 with the Windows launcher.
  popd
  exit /b 1
)
py -3 scripts\demo.py present %*
set "result=%errorlevel%"
popd
if not "%result%"=="0" pause
exit /b %result%
