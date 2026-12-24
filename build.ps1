param([switch]$SkipSnapshot)
$ErrorActionPreference = 'Stop'
Set-Location $PSScriptRoot

Write-Host 'NEON//SCOPE ATLAS — build' -ForegroundColor Cyan
if (-not $SkipSnapshot) {
    # Refresh the browser-preview snapshot from live GitHub before publishing (optional; ignore failures).
    try {
        dotnet build -c Release -v q | Out-Null
        $dev = Join-Path $PSScriptRoot 'bin\Release\net8.0-windows\win-x64\NEON-SCOPE-ATLAS.exe'
        if (Test-Path $dev) {
            & $dev --dump (Join-Path $PSScriptRoot 'web\snapshot.json') | Out-Null
            Start-Sleep -Seconds 12
            Write-Host '  snapshot refreshed' -ForegroundColor DarkGray
        }
    } catch { Write-Host '  snapshot refresh skipped' -ForegroundColor DarkYellow }
}

dotnet publish NEON-SCOPE-Atlas.csproj -c Release -o dist
if ($LASTEXITCODE -ne 0) { throw 'dotnet publish failed' }

if (Test-Path (Join-Path $PSScriptRoot '启动 ATLAS.bat')) {
    Copy-Item (Join-Path $PSScriptRoot '启动 ATLAS.bat') (Join-Path $PSScriptRoot 'dist\启动 ATLAS.bat') -Force
}
Copy-Item (Join-Path $PSScriptRoot 'README.md') (Join-Path $PSScriptRoot 'dist\README.md') -Force
Copy-Item (Join-Path $PSScriptRoot 'LICENSE') (Join-Path $PSScriptRoot 'dist\LICENSE') -Force

Write-Host ''
Write-Host 'Done:' -ForegroundColor Green
Write-Host ('  EXE: ' + (Join-Path $PSScriptRoot 'dist\NEON-SCOPE-ATLAS.exe'))
