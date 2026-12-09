@echo off
chcp 65001 >nul
rem GYRO PARTY：移除 firewall.bat 建立的防火牆規則，恢復成原本的狀態。

fltmc >nul 2>nul
if errorlevel 1 goto elevate

netsh advfirewall firewall delete rule name="SLICE PARTY" >nul 2>nul
netsh advfirewall firewall delete rule name="GYRO PARTY" >nul 2>nul
if errorlevel 1 (
  echo.
  echo  找不到「GYRO PARTY」規則，防火牆本來就是原本的狀態。
) else (
  echo.
  echo  ✔ 已移除「GYRO PARTY」規則，TCP 3000、3443 不再對外開放。
  echo    之後用 start.bat 開遊戲時會再詢問要不要開放，按「否」即可略過。
)
echo.
pause
exit /b 0

:elevate
echo.
echo  需要系統管理員權限，請在跳出的視窗按「是」。
powershell -NoProfile -NonInteractive -Command "try { Start-Process -FilePath '%~f0' -Verb RunAs -ErrorAction Stop } catch { exit 1 }"
if errorlevel 1 (
  echo  已取消。
  pause
)
exit /b 0
