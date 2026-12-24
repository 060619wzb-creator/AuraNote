# AuraNote 一键构建与发布脚本
$ErrorActionPreference = "Stop"
$Root = Split-Path -Parent $PSScriptRoot

Write-Host "[1/3] Building Web UI..." -ForegroundColor Cyan
Push-Location (Join-Path $Root "src\web")
pnpm run build
Pop-Location

Write-Host "[2/3] Stopping running AuraNote..." -ForegroundColor Cyan
Stop-Process -Name AuraNote -Force -ErrorAction SilentlyContinue
Start-Sleep -Milliseconds 300

Write-Host "[3/3] Publishing Desktop App to app\..." -ForegroundColor Cyan
$AppDir = Join-Path $Root "app"
Push-Location (Join-Path $Root "src\desktop")
dotnet publish -c Release --no-restore -o $AppDir
Pop-Location

Remove-Item (Join-Path $AppDir "*.xml"), (Join-Path $AppDir "*.pdb") -Force -ErrorAction SilentlyContinue
Write-Host "Done! Executable ready at: $AppDir\AuraNote.exe" -ForegroundColor Green
