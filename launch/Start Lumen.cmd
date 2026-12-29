@echo off
setlocal DisableDelayedExpansion
cd /d "%~dp0" || goto incomplete
if exist serve.py if exist ..\serve.mjs cd ..
if not exist dist\index.html goto incomplete
if not exist serve.mjs goto incomplete
if not exist launch\serve.py goto incomplete

node.exe -e "var v = process.versions.node.split('.'); process.exit(+v[0] > 22 || (+v[0] === 22 && +v[1] >= 18) ? 0 : 1)" 2>nul
if not errorlevel 1 (
  node.exe serve.mjs
  goto stopped
)

rem Use an installed Python runtime. Skip unconfigured Windows Store aliases.
set "PYTHON_MANAGER_AUTOMATIC_INSTALL=false"
py.exe -0p 2>nul | findstr /r "3\.[0-9]" >nul
if not errorlevel 1 (
  py.exe -3 -IS launch\serve.py
  goto stopped
)
for /f "delims=" %%P in ('where.exe python.exe 2^>nul ^| findstr /i /v WindowsApps') do (
  "%%P" -IS launch\serve.py
  goto stopped
)
echo Lumen needs an existing copy of Node.js 22.18+ or Python 3.8+. See docs\portable.md.
goto failed

:incomplete
echo Extract all of Lumen-local.zip before launching. In source, run npm run build first.
goto failed

:stopped
if not errorlevel 1 exit /b 0
:failed
pause
exit /b 1
