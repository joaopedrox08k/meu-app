@echo off
cd /d "%~dp0"
where node >nul 2>nul || (echo Instale o Node.js em https://nodejs.org & pause & exit /b)
if not exist node_modules (echo Instalando, aguarde... & call npm install)
start "" http://localhost:3333
npm start
pause
