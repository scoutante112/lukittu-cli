# Lukittu CLI

Ett litet kommandolinjeverktyg för [Lukittu](https://github.com/scoutante112/lukittu-selfhost).
Inga paket – bara Node.js 20+ och standardbiblioteket.

## Installera

### Windows 11 (PowerShell)

```powershell
irm https://raw.githubusercontent.com/scoutante112/lukittu-cli/main/install.ps1 | iex
```

Starta om PowerShell, och kontrollera:

```powershell
lukittu --version
```

### macOS / Linux / WSL / Git Bash

```sh
curl -fsSL https://license.labnat.se/install.sh | sh
# eller direkt från GitHub:
curl -fsSL https://raw.githubusercontent.com/scoutante112/lukittu-cli/main/install.sh | sh
```

## Konfigurera

```powershell
$env:LUKITTU_SERVER_URL = "https://license.labnat.se"
$env:LUKITTU_API_KEY = "<API-nyckel>"
$env:LUKITTU_TEAM_ID = "<team-id>"
```

API-nyckeln skapas i Lukittu-panelen. Lägg den i `.env` eller i miljön – aldrig
i källkod, loggar eller meddelanden.

## Kommandon

```
lukittu health
lukittu licenses list
lukittu licenses create [json] [--reveal]
lukittu tools obfuscate <fil.lua> [preset]
lukittu tools obfuscate-zip <fil.zip> [preset] [ut.zip]
lukittu tools pack-php <fil.zip> <licensnyckel> [ut.zip]
```

`lukittu help` visar allt. Preset: `Minify`, `Weak`, `Medium` (standard), `Strong`.

## Licens

AGPL-3.0-only. Se huvudprojektet för källkoden.
