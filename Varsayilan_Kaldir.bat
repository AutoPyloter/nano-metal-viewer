@echo off
chcp 65001 >nul
title Nano Metal Viewer - Dosya Iliskilendirmesini Kaldir

powershell -NoProfile -ExecutionPolicy Bypass -Command ^
  "$progId = 'NanoMetalViewer.CADFile'; " ^
  "$base = 'HKCU:\Software\Classes'; " ^
  "$exts = @('.ifc', '.step', '.stp', '.iges', '.igs'); " ^
  "foreach ($ext in $exts) { " ^
  "  $cur = (Get-ItemProperty -Path \"$base\$ext\" -ErrorAction SilentlyContinue).'(default)'; " ^
  "  if ($cur -eq $progId) { Remove-ItemProperty -Path \"$base\$ext\" -Name '(default)' -ErrorAction SilentlyContinue }; " ^
  "  Remove-ItemProperty -Path \"$base\$ext\OpenWithProgids\" -Name $progId -ErrorAction SilentlyContinue; " ^
  "}; " ^
  "Remove-Item -Path \"$base\$progId\" -Recurse -Force -ErrorAction SilentlyContinue; " ^
  "$sig = '[DllImport(\"shell32.dll\")] public static extern void SHChangeNotify(int wEventId, int uFlags, IntPtr dwItem1, IntPtr dwItem2);'; " ^
  "$shell32 = Add-Type -MemberDefinition $sig -Name 'NMVRefresh2' -Namespace 'Win32' -PassThru; " ^
  "$shell32::SHChangeNotify(0x08000000, 0, [IntPtr]::Zero, [IntPtr]::Zero); " ^
  "Write-Host 'Nano Metal Viewer dosya iliskilendirmesi kaldirildi.' -ForegroundColor Yellow;"

if "%~1" NEQ "--silent" (
  echo.
  pause
)
