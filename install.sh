#!/bin/sh
# Lukittu CLI – macOS / Linux / WSL / Git Bash
#   curl -fsSL https://license.labnat.se/install.sh | sh
#   eller: curl -fsSL https://raw.githubusercontent.com/scoutante112/lukittu-cli/main/install.sh | sh

set -eu

BASE="https://raw.githubusercontent.com/scoutante112/lukittu-cli/main"
DEST="${LUKITTU_INSTALL_DIR:-${HOME}/.lukittu/bin}"

if ! command -v node >/dev/null 2>&1; then
  echo "Node.js 20+ krävs. Installera först: https://nodejs.org" >&2
  exit 1
fi

mkdir -p "$DEST"

echo "→ Hämtar Lukittu CLI..."
if command -v curl >/dev/null 2>&1; then
  curl -fsSL "$BASE/lukittu.js" -o "$DEST/lukittu"
  curl -fsSL "$BASE/lukittu-tui.js" -o "$DEST/lukittu-tui.js"
elif command -v wget >/dev/null 2>&1; then
  wget -qO "$DEST/lukittu" "$BASE/lukittu.js"
  wget -qO "$DEST/lukittu-tui.js" "$BASE/lukittu-tui.js"
else
  echo "Varken curl eller wget finns." >&2
  exit 1
fi

chmod +x "$DEST/lukittu" "$DEST/lukittu-tui.js"

echo "✓ Installerad: $DEST/lukittu"
case ":$PATH:" in
  *":$DEST:"*) ;;
  *) echo "Lägg till i din shell: export PATH=\"\$HOME/.lukittu/bin:\$PATH\"" ;;
esac

CONFIG="${HOME}/.lukittu/config.json"
mkdir -p "$(dirname "$CONFIG")"
if [ ! -f "$CONFIG" ]; then
  printf '{\n  "serverUrl": "%s"\n}\n' "${LUKITTU_SERVER_URL:-https://license.labnat.se}" > "$CONFIG"
  chmod 600 "$CONFIG"
fi

echo
echo "Testa:"
echo "  lukittu --version"
"$DEST/lukittu" --version

if [ -t 0 ] && [ -z "${LUKITTU_API_KEY:-}" ] && ! grep -q '"apiKey"' "$CONFIG" 2>/dev/null; then
  echo
  echo "→ Startar automatisk inloggning i webbläsaren..."
  "$DEST/lukittu" login || echo "  Hoppade över inloggningen – kör lukittu login senare."
fi
