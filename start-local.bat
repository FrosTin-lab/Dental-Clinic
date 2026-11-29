@echo off
chcp 65001 >nul
cd /d "%~dp0server"
echo ============================================
echo   博雅口腔连锁管理系统 - 本地后端
echo ============================================
if not exist node_modules (
  echo [1/2] 首次启动，安装依赖...
  call npm install
)
if /i "%~1"=="reset" (
  echo [2/2] 重置演示数据...
  call node --no-warnings db/seed-cli.js --reset
)
echo 启动服务：http://127.0.0.1:3000
echo 微信开发者工具请打开本目录的上一级（项目根目录）
echo 关闭本窗口即停止服务。
echo.
call npm start
pause
