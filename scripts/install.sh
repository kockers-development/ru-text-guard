#!/usr/bin/env sh
set -eu

REPO="kockers-development/ru-text-guard"
PLUGIN_DIR="$HOME/.gemini/config/plugins/ru-text-guard"
AGENTS_SKILLS_DIR="$HOME/.agents/skills"
AGENTS_TOOLS_DIR="$HOME/.agents/tools/ru-text"

if ! command -v node >/dev/null 2>&1; then
  echo "Node.js 20+ не найден в PATH. Установи Node.js и повтори запуск." >&2
  exit 1
fi

NODE_MAJOR="$(node -p "process.versions.node.split('.')[0]")"
if [ "$NODE_MAJOR" -lt 20 ]; then
  echo "Требуется Node.js 20 или новее (найдена $(node -v))." >&2
  exit 1
fi

mkdir -p "$(dirname "$PLUGIN_DIR")" "$AGENTS_SKILLS_DIR" "$AGENTS_TOOLS_DIR"

if command -v git >/dev/null 2>&1 && [ -d "$PLUGIN_DIR/.git" ]; then
  echo "Обновляю ru-text-guard..."
  git -C "$PLUGIN_DIR" pull --ff-only
elif command -v git >/dev/null 2>&1 && [ ! -d "$PLUGIN_DIR" ]; then
  echo "Устанавливаю ru-text-guard из GitHub..."
  git clone --depth 1 "https://github.com/$REPO.git" "$PLUGIN_DIR"
else
  TMP_DIR="$(mktemp -d)"
  trap 'rm -rf "$TMP_DIR"' EXIT INT TERM
  echo "Скачиваю архив ru-text-guard..."
  curl -fsSL "https://github.com/$REPO/archive/refs/heads/main.zip" -o "$TMP_DIR/repo.zip"
  unzip -q "$TMP_DIR/repo.zip" -d "$TMP_DIR"
  SRC="$TMP_DIR/ru-text-guard-main"
  mkdir -p "$PLUGIN_DIR/assets" "$PLUGIN_DIR/dist" "$PLUGIN_DIR/skills" "$PLUGIN_DIR/agents"
  cp "$SRC/plugin.json" "$SRC/hooks.json" "$SRC/README.md" "$SRC/LICENSE" "$SRC/SECURITY.md" "$PLUGIN_DIR/"
  cp "$SRC/assets/logo.svg" "$PLUGIN_DIR/assets/"
  cp "$SRC/dist/"* "$PLUGIN_DIR/dist/"
  cp -R "$SRC/skills/"* "$PLUGIN_DIR/skills/"
  cp -R "$SRC/agents/"* "$PLUGIN_DIR/agents/"
fi

cp -R "$PLUGIN_DIR/skills/ru-text" "$AGENTS_SKILLS_DIR/"
cp -R "$PLUGIN_DIR/skills/nickture-text-ru" "$AGENTS_SKILLS_DIR/"
cp "$PLUGIN_DIR/dist/check.cjs" "$PLUGIN_DIR/dist/lib.cjs" "$AGENTS_TOOLS_DIR/"

echo "Готово: $PLUGIN_DIR"
echo "Скиллы и check.cjs также скопированы в $HOME/.agents/"
echo "Перезапусти Antigravity — хук и скиллы заработают автоматически."
