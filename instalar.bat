@echo off
chcp 65001 >nul
title Instalador - Fabrica Dark
cd /d "%~dp0"
echo.
echo  ===== Instalando a Fabrica Dark =====
echo.
where node >nul 2>nul
if errorlevel 1 (
  echo  O Node.js nao esta instalado. Tentando instalar automaticamente...
  where winget >nul 2>nul
  if errorlevel 1 (
    echo  Baixe e instale o Node.js LTS no site que vai abrir, depois rode este instalador de novo.
    start "" https://nodejs.org
    pause
    exit /b
  )
  winget install -e --id OpenJS.NodeJS.LTS --accept-source-agreements --accept-package-agreements
  echo.
  echo  Node.js instalado. FECHE esta janela e de dois cliques em instalar.bat de novo.
  pause
  exit /b
)
echo  Node.js encontrado:
node -v
echo.
echo  Baixando os componentes (pode levar alguns minutos)...
call npm install --no-audit --no-fund
if errorlevel 1 (
  echo.
  echo  Deu erro na instalacao. Verifique sua internet e tente de novo.
  pause
  exit /b
)
echo.
echo  Criando atalho "Fabrica Dark" na area de trabalho...
powershell -NoProfile -ExecutionPolicy Bypass -Command "$d=[Environment]::GetFolderPath('Desktop'); $s=(New-Object -ComObject WScript.Shell).CreateShortcut((Join-Path $d 'Fabrica Dark.lnk')); $s.TargetPath='%~dp0iniciar.bat'; $s.WorkingDirectory='%~dp0'; $s.IconLocation='shell32.dll,115'; $s.Save()"
echo.
echo  ===== Pronto! =====
echo  Use o atalho "Fabrica Dark" na area de trabalho para abrir.
echo.
pause
call "%~dp0iniciar.bat"
