@echo off
chcp 65001 >nul
title Nano Metal Viewer - Varsayilan Uygulama Kurulumu
set "APP_DIR=%~dp0"
if "%APP_DIR:~-1%"=="\" set "APP_DIR=%APP_DIR:~0,-1%"

powershell -NoProfile -ExecutionPolicy Bypass -Command ^
  "$appDir = $env:APP_DIR; " ^
  "$vbs = Join-Path $appDir 'NanoMetalViewer.vbs'; " ^
  "$ico = Join-Path $appDir 'dist\nano-metal-logo.ico'; " ^
  "if (-not (Test-Path $vbs)) { Write-Error 'NanoMetalViewer.vbs bulunamadi!'; exit 1 }; " ^
  "$progId = 'NanoMetalViewer.CADFile'; " ^
  "$cmd = 'wscript.exe \"' + $vbs + '\" \"%%1\"'; " ^
  "$base = 'HKCU:\Software\Classes'; " ^
  "New-Item -Path \"$base\$progId\" -Force | Out-Null; " ^
  "Set-ItemProperty -Path \"$base\$progId\" -Name '(default)' -Value 'Nano Metal Viewer 3B Model'; " ^
  "Set-ItemProperty -Path \"$base\$progId\" -Name 'FriendlyTypeName' -Value 'Nano Metal Viewer 3B Model'; " ^
  "if (Test-Path $ico) { New-Item -Path \"$base\$progId\DefaultIcon\" -Force | Out-Null; Set-ItemProperty -Path \"$base\$progId\DefaultIcon\" -Name '(default)' -Value ('\"' + $ico + '\"') }; " ^
  "New-Item -Path \"$base\$progId\shell\open\" -Force | Out-Null; " ^
  "Set-ItemProperty -Path \"$base\$progId\shell\open\" -Name '(default)' -Value 'Nano Metal Viewer ile Ac'; " ^
  "if (Test-Path $ico) { Set-ItemProperty -Path \"$base\$progId\shell\open\" -Name 'Icon' -Value ('\"' + $ico + '\"') }; " ^
  "New-Item -Path \"$base\$progId\shell\open\command\" -Force | Out-Null; " ^
  "Set-ItemProperty -Path \"$base\$progId\shell\open\command\" -Name '(default)' -Value $cmd; " ^
  "$exts = @('.ifc', '.step', '.stp', '.iges', '.igs'); " ^
  "foreach ($ext in $exts) { " ^
  "  New-Item -Path \"$base\$ext\" -Force | Out-Null; " ^
  "  Set-ItemProperty -Path \"$base\$ext\" -Name '(default)' -Value $progId; " ^
  "  New-Item -Path \"$base\$ext\OpenWithProgids\" -Force | Out-Null; " ^
  "  New-ItemProperty -Path \"$base\$ext\OpenWithProgids\" -Name $progId -Value '' -PropertyType String -Force | Out-Null; " ^
  "}; " ^
  "$ws = New-Object -ComObject WScript.Shell; " ^
  "$lnkPath = Join-Path ([Environment]::GetFolderPath('Desktop')) 'Nano Metal Viewer.lnk'; " ^
  "$sc = $ws.CreateShortcut($lnkPath); " ^
  "$sc.TargetPath = 'wscript.exe'; " ^
  "$sc.Arguments = '\"' + $vbs + '\"'; " ^
  "$sc.WorkingDirectory = $appDir; " ^
  "$sc.Description = 'Nano Metal Viewer (IFC / STEP / IGES)'; " ^
  "if (Test-Path $ico) { $sc.IconLocation = $ico }; " ^
  "$sc.Save(); " ^
  "$sig = '[DllImport(\"shell32.dll\")] public static extern void SHChangeNotify(int wEventId, int uFlags, IntPtr dwItem1, IntPtr dwItem2);'; " ^
  "$shell32 = Add-Type -MemberDefinition $sig -Name 'NMVRefresh' -Namespace 'Win32' -PassThru; " ^
  "$shell32::SHChangeNotify(0x08000000, 0, [IntPtr]::Zero, [IntPtr]::Zero); " ^
  "Write-Host ''; " ^
  "Write-Host 'BASARILI: .ifc, .step, .stp, .iges ve .igs dosyalari Nano Metal Viewer ile iliskilendirildi!' -ForegroundColor Green; " ^
  "Write-Host ('Masaustu kisayolu olusturuldu: ' + $lnkPath) -ForegroundColor Cyan; " ^
  "Write-Host 'Artik herhangi bir IFC, STEP veya IGES dosyasina cift tiklayarak dogrudan acabilirsiniz.' -ForegroundColor White;"

if "%~1" NEQ "--silent" (
  echo.
  pause
)
