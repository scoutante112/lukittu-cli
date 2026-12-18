$ErrorActionPreference = 'Stop'

$Base = 'https://raw.githubusercontent.com/scoutante112/lukittu-cli/main'
$Dest = Join-Path $env:USERPROFILE '.lukittu\bin'
New-Item -ItemType Directory -Force -Path $Dest | Out-Null

if (-not (Get-Command node -ErrorAction SilentlyContinue)) {
  throw "Node saknas. Installera först: winget install OpenJS.NodeJS.LTS"
}

Write-Host "→ Hämtar Lukittu CLI..."
Invoke-WebRequest -UseBasicParsing "$Base/lukittu.js" -OutFile (Join-Path $Dest 'lukittu.js')
Invoke-WebRequest -UseBasicParsing "$Base/lukittu-tui.js" -OutFile (Join-Path $Dest 'lukittu-tui.js')

@'
@echo off
node "%~dp0lukittu.js" %*
'@ | Set-Content -Path (Join-Path $Dest 'lukittu.cmd') -Encoding Ascii

$userPath = [Environment]::GetEnvironmentVariable('Path', 'User')
if ($userPath -notlike "*$Dest*") {
  [Environment]::SetEnvironmentVariable('Path', "$userPath;$Dest", 'User')
}
if ($env:Path -notlike "*$Dest*") {
  $env:Path += ";$Dest"
}

Write-Host "✓ Installerad: $Dest\lukittu.cmd"
Write-Host "Testa:  lukittu --version"
Write-Host "Starta om PowerShell om kommandot inte hittas."

$Config = Join-Path $env:USERPROFILE '.lukittu\config.json'
if (-not $env:LUKITTU_API_KEY -and -not (Test-Path $Config)) {
  Write-Host "→ Startar automatisk inloggning i webbläsaren..."
  try { & "$Dest\lukittu.cmd" login } catch { Write-Host "  Hoppade över inloggningen – kör lukittu login senare." }
}
