@echo off
chcp 65001 >nul
rem GYRO PARTY：在 Windows 防火牆開放遊戲用的連接埠（TCP 3000、3443），
rem 只限「私人網路／網域網路」，讓同一個 Wi-Fi 的手機連得進來。
rem 移除方法：雙擊 firewall-remove.bat

fltmc >nul 2>nul
if errorlevel 1 goto elevate

netsh advfirewall firewall delete rule name="SLICE PARTY" >nul 2>nul
netsh advfirewall firewall delete rule name="GYRO PARTY" >nul 2>nul
netsh advfirewall firewall add rule name="GYRO PARTY" dir=in action=allow protocol=TCP localport=3000,3443 profile=private,domain >nul
if errorlevel 1 (
  echo.
  echo  ✖ 防火牆設定失敗，請改用「以系統管理員身分執行」這個檔案。
) else (
  echo.
  echo  ✔ 已在防火牆開放 TCP 3000、3443（私人／網域網路）
  echo    手機現在可以連進來了，遊戲不用重開。
)
powershell -NoProfile -NonInteractive -Command "if (Get-NetConnectionProfile | Where-Object NetworkCategory -eq 'Public' | Where-Object IPv4Connectivity -ne 'NoTraffic') { exit 1 }" >nul 2>nul
if errorlevel 1 (
  echo.
  echo  ⚠ 目前連線的網路被 Windows 設成「公用網路」，手機可能還是連不進來。
  echo    請到 設定 → 網路和網際網路 → Wi-Fi → 這個網路的內容 → 改成「私人網路」
)
echo.
if /i "%~1"=="/auto" (
  timeout /t 4 >nul
) else (
  pause
)
exit /b 0

:elevate
echo.
echo  需要系統管理員權限來設定防火牆，請在跳出的視窗按「是」。
if /i "%~1"=="/auto" (
  powershell -NoProfile -NonInteractive -Command "try { Start-Process -FilePath '%~f0' -ArgumentList '/auto' -Verb RunAs -Wait -ErrorAction Stop } catch { exit 1 }"
) else (
  powershell -NoProfile -NonInteractive -Command "try { Start-Process -FilePath '%~f0' -Verb RunAs -ErrorAction Stop } catch { exit 1 }"
)
if errorlevel 1 (
  echo  已取消。之後手機連不進來時，可以再雙擊 firewall.bat。
  if /i not "%~1"=="/auto" pause
)
exit /b 0
