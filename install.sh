#!/usr/bin/env bash
# install.sh — Install qa-skills to ~/.qa-skills
#
# Prerequisites (manual — see README.md):
#   1. Install nvm from https://github.com/nvm-sh/nvm
#   2. Restart terminal so nvm is available
#
# This script does NOT auto-install nvm because:
#   - curl-pipe-bash requires interactive shell restart (PATH not updated)
#   - Corporate proxies often block raw.githubusercontent.com
#   - Adding to shell profile requires sourcing in a new shell anyway

set -euo pipefail

INSTALL_DIR="${QA_SKILLS_HOME:-$HOME/.qa-skills}"
REPO_URL="${QA_SKILLS_REPO_URL:-https://github.com/your-org/qa-skills.git}"

# ── 1. Source nvm ─────────────────────────────────────────────────────────────
export NVM_DIR="$HOME/.nvm"
if [ -s "$NVM_DIR/nvm.sh" ]; then
  # shellcheck source=/dev/null
  \. "$NVM_DIR/nvm.sh"
elif command -v nvm &>/dev/null; then
  : # already available
else
  echo "Error: nvm not found."
  echo ""
  echo "Manual prerequisite: install nvm from https://github.com/nvm-sh/nvm"
  echo "  curl -o- https://raw.githubusercontent.com/nvm-sh/nvm/v0.40.1/install.sh | bash"
  echo "Then restart your terminal and re-run this script."
  exit 2
fi

# ── 2. Node (>=22, skip install if already present) ──────────────────────────
NODE_FLOOR=22
_INSTALL_NVMRC="$(cat "${QA_SKILLS_HOME:-$HOME/.qa-skills}/.nvmrc" 2>/dev/null | tr -d '[:space:]')"
TARGET_VER="${_INSTALL_NVMRC:-$NODE_FLOOR}"
_nvmrc_major="${TARGET_VER%%.*}"
if echo "$_nvmrc_major" | grep -qE '^[0-9]+$' && [ "$_nvmrc_major" -lt "$NODE_FLOOR" ]; then
  TARGET_VER="$NODE_FLOOR"
fi

_HAS_COMPAT=false
_COMPAT_VER=""
for _v in $(nvm ls --no-colors 2>/dev/null | grep -oE 'v[0-9]+\.[0-9]+\.[0-9]+' | sed 's/v//' || true); do
  _major="${_v%%.*}"
  echo "$_major" | grep -qE '^[0-9]+$' || continue
  if [ "$_major" -ge "$NODE_FLOOR" ]; then
    _HAS_COMPAT=true; _COMPAT_VER="$_v"; break
  fi
done

if [ "$_HAS_COMPAT" = true ]; then
  nvm use "$TARGET_VER" 2>/dev/null || nvm use "${_COMPAT_VER%%.*}" 2>/dev/null || \
    { echo "Error: could not activate Node $TARGET_VER. Run 'nvm install $TARGET_VER' first."; exit 1; }
else
  nvm install "$TARGET_VER"
  nvm use "$TARGET_VER"
fi
echo "Using Node $(node --version)"

# ── 3. Clone or update ───────────────────────────────────────────────────────
if [ -d "$INSTALL_DIR/.git" ]; then
  echo "qa-skills already installed at $INSTALL_DIR — updating..."
  git -C "$INSTALL_DIR" pull
else
  echo "Cloning qa-skills to $INSTALL_DIR..."
  git clone "$REPO_URL" "$INSTALL_DIR"
fi

# ── 4. Run setup ──────────────────────────────────────────────────────────────
bash "$INSTALL_DIR/setup" --ci

# ── 5. Symlink for Claude Code skills discovery ───────────────────────────────
# ~/.claude/skills/ must contain skill directories directly (each with SKILL.md),
# so we link each individual skill rather than the whole repo.
CLAUDE_SKILLS_DIR="$HOME/.claude/skills"
mkdir -p "$CLAUDE_SKILLS_DIR"
for skill_dir in "$INSTALL_DIR/skills"/*/; do
  skill_name=$(basename "$skill_dir")
  symlink="$CLAUDE_SKILLS_DIR/$skill_name"
  if [ -L "$symlink" ]; then
    echo "Claude skill symlink already exists: $symlink"
  else
    ln -s "$skill_dir" "$symlink"
    echo "Created Claude skill symlink: $symlink → $skill_dir"
  fi
done

# ── 6. Symlink for Claude Code agents discovery ──────────────────────────────
CLAUDE_AGENTS_DIR="$HOME/.claude/agents"
mkdir -p "$CLAUDE_AGENTS_DIR"
AGENTS_SRC="$INSTALL_DIR/.github/agents"
if [ -d "$AGENTS_SRC" ]; then
  for agent_file in "$AGENTS_SRC"/*.agent.md; do
    [ -f "$agent_file" ] || continue
    agent_name=$(basename "$agent_file")
    symlink="$CLAUDE_AGENTS_DIR/$agent_name"
    if [ -L "$symlink" ]; then
      echo "Claude agent symlink already exists: $symlink"
    else
      ln -s "$agent_file" "$symlink"
      echo "Created Claude agent symlink: $symlink → $agent_file"
    fi
  done
fi

# ── 7. Add bin/ to PATH ───────────────────────────────────────────────────────
BIN_DIR="$INSTALL_DIR/bin"
SHELL_RC=""
if [ -f "$HOME/.zshrc" ]; then
  SHELL_RC="$HOME/.zshrc"
elif [ -f "$HOME/.bashrc" ]; then
  SHELL_RC="$HOME/.bashrc"
fi

PATH_LINE="export PATH=\"$BIN_DIR:\$PATH\""

if [ -n "$SHELL_RC" ]; then
  if ! grep -qF "$BIN_DIR" "$SHELL_RC" 2>/dev/null; then
    echo "" >> "$SHELL_RC"
    echo "# qa-skills" >> "$SHELL_RC"
    echo "$PATH_LINE" >> "$SHELL_RC"
    echo "Added $BIN_DIR to PATH in $SHELL_RC"
  else
    echo "PATH already contains $BIN_DIR"
  fi
fi

echo ""
echo "Installation complete!"
echo ""
echo "Next steps:"
echo "  1. Restart your terminal (or run: source $SHELL_RC)"
echo "  2. Run the setup wizard: qa-skills setup"
echo "     (walks through all credentials and validates with doctor)"
