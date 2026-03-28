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

# ── 2. Node 25 ────────────────────────────────────────────────────────────────
nvm install 25
nvm use 25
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
    echo "Claude symlink already exists: $symlink"
  else
    ln -s "$skill_dir" "$symlink"
    echo "Created Claude symlink: $symlink → $skill_dir"
  fi
done

# ── 6. Add bin/ to PATH ───────────────────────────────────────────────────────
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
echo "  2. Copy .env.example to .env: cp $INSTALL_DIR/.env.example $INSTALL_DIR/.env"
echo "  3. Fill in your credentials in $INSTALL_DIR/.env"
echo "  4. Run: qa-skills doctor"
