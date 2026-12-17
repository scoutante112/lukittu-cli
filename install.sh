#!/bin/sh
# macOS / Linux / WSL / Git Bash
set -eu

BASE="https://raw.githubusercontent.com/scoutante112/lukittu-cli/main"
DEST="${HOME}/.lukittu/bin"

command -v node >/dev/null 2>&1 || {
  echo "Node 20+ krävs. Installera Node först." >&2
  exit 1
}

mkdir -p "$DEST"
echo "→ Hämtar Lukittu CLI..."
curl -fsSL "$BASE/lukittu.js" -o "$DEST/lukittu"
chmod +x "$DEST/lukittu"

echo "✓ Installerad: $DEST/lukittu"
case ":$PATH:" in
  *":$DEST:"*) ;;
  *) echo "Lägg till i din shell: export PATH=\"\$HOME/.lukittu/bin:\$PATH\"" ;;
esac
echo "Testa:  lukittu --version"
