@echo off
rem Starts a small local web server for Cinder and Crown and opens the game in your browser.
rem Keep the window that opens; close it when you are done playing.
powershell -NoProfile -ExecutionPolicy Bypass -File "%~dp0tools\serve.ps1"
if errorlevel 1 pause
