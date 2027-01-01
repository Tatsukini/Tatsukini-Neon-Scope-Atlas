@echo off
cd /d "%~dp0"
if exist "NEON-SCOPE-ATLAS.exe" (
  start "" "NEON-SCOPE-ATLAS.exe"
) else if exist "dist\NEON-SCOPE-ATLAS.exe" (
  start "" "dist\NEON-SCOPE-ATLAS.exe"
) else (
  echo NEON-SCOPE-ATLAS.exe not found. Run build.ps1 first.
  pause
)
