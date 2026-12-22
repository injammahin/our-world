@echo off
cd /d "%~dp0"
if not exist node_modules call npm install
rem the live (multiplayer) server, in its own window
start "Garden live server" cmd /k node server/server.js --dev
call npx vite
pause
