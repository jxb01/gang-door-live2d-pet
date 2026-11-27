@echo off
chcp 65001 >nul
set "ELECTRON_RUN_AS_NODE="
cd /d "%~dp0"

if not exist "node_modules\electron\dist\electron.exe" (
  echo 还没装依赖，先跑 npm install ...
  call npm install --no-audit --no-fund
)

if not exist "assets\刚的门\刚的门.moc3" goto fetch
if not exist "vendor\live2dcubismcore.min.js" goto fetch
goto run

:fetch
echo 首次运行：下载模型和 Cubism Core ...
node "scripts\fetch-model.mjs"
if errorlevel 1 (
  echo.
  echo 资源没准备好，先解决上面的报错再试。
  pause
  exit /b 1
)

:run
start "" "%~dp0node_modules\electron\dist\electron.exe" "%~dp0."