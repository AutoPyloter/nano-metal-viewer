@echo off
chcp 65001 >nul
title Nano Metal Viewer (IFC / STEP / IGES)
cd /d "%~dp0"

set "NODE_BIN=node.exe"
if exist "runtime\node.exe" (
  set "NODE_BIN=runtime\node.exe"
) else (
  if not exist "dist\index.html" (
    if not exist "node_modules" (
      echo Bagimliliklar yukleniyor...
      call npm install
      if errorlevel 1 (
        echo HATA: npm install basarisiz oldu.
        pause
        exit /b 1
      )
    )
    echo Uygulama derleniyor...
    call npm run build
    if errorlevel 1 (
      echo HATA: Derleme basarisiz oldu.
      pause
      exit /b 1
    )
  )
)

echo Nano Metal Viewer baslatiliyor...
"%NODE_BIN%" open-file.mjs %*
