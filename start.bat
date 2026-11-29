@echo off
setlocal EnableDelayedExpansion
chcp 65001 >nul
cd /d "%~dp0"

set "PORT=3456"
if not "%~1"=="" set "PORT=%~1"

echo ================================================
echo   文献调研时间轴工作台 (Vue + Vite + Flask)
echo   目标地址: http://localhost:%PORT%
echo ================================================

set "PY_EXE="
set "CHECK_CMD=import flask, flask_cors, requests, mammoth, docx, markdown, markdownify, bs4, bleach"

REM 1. 优先检查项目本地虚拟环境 .venv
if exist ".venv\Scripts\python.exe" (
  ".venv\Scripts\python.exe" -c "%CHECK_CMD%" >nul 2>&1
  if not errorlevel 1 set "PY_EXE=%~dp0.venv\Scripts\python.exe"
)

REM 2. 遍历 PATH 中全部 python.exe，自动选取已安装完整依赖的解释器
if not defined PY_EXE (
  for /f "delims=" %%P in ('where python 2^>nul') do (
    if not defined PY_EXE (
      echo "%%P" | findstr /i "WindowsApps" >nul
      if errorlevel 1 (
        "%%P" -c "%CHECK_CMD%" >nul 2>&1
        if not errorlevel 1 set "PY_EXE=%%P"
      )
    )
  )
)

REM 3. 若仍未找到，尝试常见 Anaconda / Miniconda 路径
if not defined PY_EXE (
  for %%C in (
    "D:\anaconda\python.exe"
    "C:\anaconda\python.exe"
    "%USERPROFILE%\anaconda3\python.exe"
    "%USERPROFILE%\miniconda3\python.exe"
  ) do (
    if not defined PY_EXE if exist %%~C (
      %%~C -c "%CHECK_CMD%" >nul 2>&1
      if not errorlevel 1 set "PY_EXE=%%~C"
    )
  )
)

REM 4. 若机器上任何 Python 都缺少依赖，则自动安装 backend\requirements.txt
if not defined PY_EXE (
  for /f "delims=" %%P in ('where python 2^>nul') do (
    if not defined PY_EXE (
      echo "%%P" | findstr /i "WindowsApps" >nul
      if errorlevel 1 set "PY_EXE=%%P"
    )
  )
  if not defined PY_EXE (
    echo [错误] 未检测到可用的 Python 环境，请先安装 Python 3.10+ 或 Anaconda。
    pause
    exit /b 1
  )
  echo [提示] 当前 Python 环境缺少后端依赖，正在自动安装 backend\requirements.txt ...
  "!PY_EXE!" -m pip install -r backend\requirements.txt
  if errorlevel 1 (
    echo [错误] 依赖安装失败，请检查网络或手动执行: "!PY_EXE!" -m pip install -r backend\requirements.txt
    pause
    exit /b 1
  )
)

REM 将所选 Python 所在目录及其 Library\bin 加入 PATH，避免 Anaconda DLL 加载问题
for %%I in ("!PY_EXE!") do set "PY_DIR=%%~dpI"
set "PATH=!PY_DIR!;!PY_DIR!Scripts;!PY_DIR!Library\bin;!PATH!"
echo [环境] 使用 Python: !PY_EXE!

REM 5. 检查项目内 Pi Agent CLI
if not exist "node_modules\@mariozechner\pi-coding-agent\dist\cli.js" (
  echo [准备] 首次运行：正在安装项目内 Pi Agent CLI ...
  call npm ci
  if errorlevel 1 (
    echo [错误] npm ci 执行失败。
    pause
    exit /b 1
  )
)

REM 6. 检查前端构建产物
if not exist "frontend\dist\index.html" (
  echo [准备] 首次运行：正在构建 Vue + Vite 前端 ...
  pushd frontend
  if not exist "node_modules" call npm install
  call npm run build
  popd
  if errorlevel 1 (
    echo [错误] 前端构建失败。
    pause
    exit /b 1
  )
)

REM 7. 延迟 2 秒自动打开浏览器（支持 NO_BROWSER=1 跳过，便于脚本测试）
if not "%NO_BROWSER%"=="1" (
  start /b cmd /c "timeout /t 2 /nobreak >nul && start "" http://localhost:%PORT%"
)

echo [启动] 正在启动 Flask 后端服务...
"!PY_EXE!" -m backend.app
if errorlevel 1 (
  echo.
  echo [错误] 服务异常退出，请查看上方报错信息。
  pause
)
endlocal
