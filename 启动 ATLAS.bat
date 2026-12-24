@echo off
cd /d "%~dp0"
if exist "dist\NEON-SCOPE-ATLAS.exe" (
  start "" "dist\NEON-SCOPE-ATLAS.exe"
) else (
  echo dist\NEON-SCOPE-ATLAS.exe not found. Run build.ps1 first.
  pause
)
