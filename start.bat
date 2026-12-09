@echo off
chcp 65001 >nul
cd /d "%~dp0"
where node >nul 2>nul
if errorlevel 1 (
  echo 找不到 Node.js，請先安裝：https://nodejs.org/
  pause
  exit /b 1
)
if not exist node_modules (
  echo 第一次執行，安裝套件中...
  call npm install
)
netsh advfirewall firewall show rule name="GYRO PARTY" dir=in >nul 2>nul
if errorlevel 1 netsh advfirewall firewall show rule name="SLICE PARTY" dir=in >nul 2>nul
if errorlevel 1 (
  echo.
  echo 【第一次使用】要讓手機連進這台電腦，需要在 Windows 防火牆開放遊戲用的連接埠。
  call "%~dp0firewall.bat" /auto
)
node server.js
pause
