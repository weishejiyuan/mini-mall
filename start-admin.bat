@echo off
chcp 65001 >nul
setlocal
cd /d "%~dp0"

where node >nul 2>nul
if errorlevel 1 (
  echo [错误] 未检测到 Node.js，请先安装 Node.js 22.18 或以上版本（推荐 26.x）：https://nodejs.org/
  pause
  exit /b 1
)

if not exist "node_modules\next" (
  echo 首次运行：正在安装依赖 ...
  call npm install
  if errorlevel 1 goto :fail
)

if not exist "prisma\dev.db" (
  echo 首次运行：正在初始化数据库与演示数据 ...
  call npm run db:setup
  if errorlevel 1 goto :fail
)

node scripts\mini-mall-start.mjs admin
if errorlevel 1 goto :fail
exit /b 0

:fail
echo [错误] 启动失败，请查看上面的提示。
pause
exit /b 1
