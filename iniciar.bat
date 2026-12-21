@echo off
chcp 65001 >nul
title Fabrica Dark (deixe esta janela aberta)
cd /d "%~dp0"
where node >nul 2>nul || (echo Rode o instalar.bat primeiro. & pause & exit /b)
if not exist node_modules\ffmpeg-static (echo Rode o instalar.bat primeiro. & pause & exit /b)
start "" /min cmd /c "timeout /t 3 >nul & start http://localhost:3333"
echo.
echo  Fabrica Dark abrindo no navegador: http://localhost:3333
echo  Deixe esta janela aberta enquanto os videos sao produzidos e enviados.
echo  Para fechar o app, feche esta janela.
echo.
node src\server.js
pause
