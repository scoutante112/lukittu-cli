# Lukittu CLI

Ett tunt kommandolinjeverktyg utan externa paket. Det pratar med Lukittus
REST-API och MCP-server – samma behörighet som panelen och AI-agenter använder.

## Installera

macOS / Linux / WSL:

```sh
curl -fsSL https://license.labnat.se/install.sh | sh
```

Windows (PowerShell):

```powershell
irm https://raw.githubusercontent.com/scoutante112/lukittu-cli/main/install.ps1 | iex
```

Kontrollera:

```sh
lukittu --version
```

## Miljö

```sh
export LUKITTU_SERVER_URL=https://license.labnat.se
export LUKITTU_API_KEY=<team-API-nyckel>
export LUKITTU_TEAM_ID=<team-id>
export LUKITTU_PRODUCT_ID=<produkt-id>   # valfritt
export LUKITTU_LICENSE_KEY=<testlicens>  # valfritt
```

API-nyckeln skapas i panelen. Spara den i `.env` – aldrig i källkod, loggar
eller meddelanden.

## Kommandon

| Kommando | Vad det gör |
| --- | --- |
| `health` | Kontrollerar att servern svarar. |
| `init [--json] [--product <namn>]` | Skapar testlicens och skriver `.env` i projektet. |
| `validate [nyckel]` | Kör en riktig licenskontroll mot servern. |
| `licenses list [limit]` | Listar licenser (maskerade nycklar). |
| `licenses issue [json] [--reveal]` | Skapar licens. `--reveal` visar hela nyckeln. |
| `licenses get <nyckel\|id>` | Visar licensdetaljer. |
| `licenses suspend <nyckel\|id>` | Spärrar en licens. |
| `licenses reinstate <nyckel\|id>` | Återställer en licens. |
| `products list` | Listar produkter. |
| `customers list/create` | Listar/skapar kunder. |
| `releases list [productId]` | Listar releaser. |
| `statistics` | Teamstatistik. |
| `mcp install` | Skriver ut MCP-konfiguration för AI-klienten. |
| `mcp <tool> [json]` | Anropar valfritt MCP-verktyg direkt. |
| `tui` | Interaktivt terminal-dashboard (som SunLicense-skärmbilden). |
| `seal <fil> [preset] [-o <ut>]` | Obfuskerar Lua/zip via servern. |
| `tools obfuscate/obfuscate-zip/pack-php` | Filoperationer. |
| `open` | Öppnar dashboarden i webbläsaren. |
| `guide` | Kort snabbguide på svenska. |

Presets för obfuskering: `Minify`, `Weak`, `Medium` (standard), `Strong`.

## Exempel

```sh
lukittu init --json --product "P4 panel"
lukittu licenses issue '{"expirationType":"DURATION","expirationStart":"CREATION","expirationDays":30,"hwidLimit":3}' --reveal
lukittu licenses suspend XXXXX-...
lukittu licenses reinstate XXXXX-...
lukittu validate
lukittu mcp list_products '{}'
lukittu tools obfuscate-zip resource.zip Strong obfuscated.zip
```

## Skillnad mot SunLicense CLI

Kommandona är medvetet lika, men backend är Lukittu:

- `init` använder MCP `create_license` och skriver Lukittu-variabler till `.env`.
- `validate` anropar `/api/v1/client/teams/{teamId}/verification/verify`.
- `seal` använder Lukittus obfuskerings-API (inte riktig `seal`/`unseal`).
- `mcp install` pekar på `https://license.labnat.se/api/mcp`.
- Alla HTTP-api:er finns i `https://license.labnat.se/openapi.json`.

För riktig 3D-skyddning används Cfx Asset Escrow – se `fivem/escrow/`.
