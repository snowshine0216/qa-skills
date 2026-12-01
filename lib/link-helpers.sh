#!/usr/bin/env bash
# lib/link-helpers.sh — Shared linking logic for setup, install.sh, qa-skills link
#
# Provides:
#   link_skills <source_dir>   — links skills into ~/.claude/skills/
#   link_agents <source_dir>   — links agents into ~/.claude/agents/
#   prune_dead_links <dir> <source_prefix>  — removes dead symlinks owned by us
#   migrate_copilot            — removes stale ~/.copilot/ symlinks
#   install_freshness_hooks <source_dir> — installs upgrade/knowledge hooks (claude, codex, copilot)
#
# Usage: source lib/link-helpers.sh
#        link_skills "$SCRIPT_DIR"
#        link_agents "$SCRIPT_DIR"

# Link skills from <source_dir>/skills/*/ into ~/.claude/skills/
# Each skill dir must contain SKILL.md to be linked.
# Preserves real directories. Only overwrites symlinks owned by <source_dir>.
link_skills() {
  local source_dir="$1"
  local target_base="$HOME/.claude/skills"
  mkdir -p "$target_base"

  local _linked=0 _updated=0 _skipped=0

  for _skill_dir in "$source_dir"/skills/*/; do
    _skill_dir="${_skill_dir%/}"
    local _name
    _name=$(basename "$_skill_dir")
    [ -f "$_skill_dir/SKILL.md" ] || continue
    local _target="$target_base/$_name"

    if [ -L "$_target" ]; then
      local _existing
      _existing=$(readlink "$_target")
      if [ "${_existing#"$source_dir/"}" != "$_existing" ] || [ ! -e "$_target" ]; then
        # Owned by us or dead — safe to overwrite
        ln -sfn "$_skill_dir" "$_target"
        _updated=$(( _updated + 1 ))
      else
        echo "  SKIP $_name (symlink owned by another repo: $_existing)"
        _skipped=$(( _skipped + 1 ))
      fi
    elif [ -d "$_target" ]; then
      echo "  SKIP $_name (real dir exists — remove manually to link from this repo)"
      _skipped=$(( _skipped + 1 ))
    else
      ln -sfn "$_skill_dir" "$_target"
      _linked=$(( _linked + 1 ))
    fi
  done

  if [ $(( _linked + _updated )) -eq 0 ] && [ "$_skipped" -eq 0 ]; then
    echo "  WARNING: no skills found in $source_dir/skills/" >&2
  fi

  echo "Skills: $_linked linked, $_updated updated, $_skipped skipped"
}

# Link agents from <source_dir>/.github/agents/*.agent.md into ~/.claude/agents/
# Preserves real files. Only overwrites symlinks owned by <source_dir>.
link_agents() {
  local source_dir="$1"
  local target_base="$HOME/.claude/agents"
  local agents_src="$source_dir/.github/agents"
  mkdir -p "$target_base"

  local _linked=0 _updated=0 _skipped=0

  if [ ! -d "$agents_src" ]; then
    echo "Agents: 0 linked (no .github/agents/ directory)"
    return 0
  fi

  for _agent_file in "$agents_src"/*.agent.md; do
    [ -f "$_agent_file" ] || continue
    local _name
    _name=$(basename "$_agent_file")
    local _target="$target_base/$_name"

    if [ -L "$_target" ]; then
      local _existing
      _existing=$(readlink "$_target")
      if [ "${_existing#"$source_dir/"}" != "$_existing" ] || [ ! -e "$_target" ]; then
        ln -sfn "$_agent_file" "$_target"
        _updated=$(( _updated + 1 ))
      else
        echo "  SKIP $_name (symlink owned by another repo: $_existing)"
        _skipped=$(( _skipped + 1 ))
      fi
    elif [ -f "$_target" ]; then
      echo "  SKIP $_name (real file exists — remove manually to link from this repo)"
      _skipped=$(( _skipped + 1 ))
    else
      ln -sfn "$_agent_file" "$_target"
      _linked=$(( _linked + 1 ))
    fi
  done

  echo "Agents: $_linked linked, $_updated updated, $_skipped skipped"
}

# Remove dead symlinks in <dir> that point into <source_prefix>.
# Only prunes symlinks whose readlink target starts with <source_prefix>.
prune_dead_links() {
  local dir="$1"
  local source_prefix="$2"

  for _link in "$dir"/*; do
    [ -L "$_link" ] || continue
    [ -e "$_link" ] && continue
    # Only prune if this symlink was ours
    local _target
    _target=$(readlink "$_link")
    if [ "${_target#"$source_prefix/"}" != "$_target" ]; then
      rm -f "$_link"
      echo "  pruned: $(basename "$_link")"
    fi
  done
}

# Migrate away from old ~/.copilot/ symlinks that pointed into our repo.
# Safe to call multiple times — no-op if nothing to clean.
migrate_copilot() {
  local source_dir="$1"
  local copilot_dir="$HOME/.copilot"

  [ -d "$copilot_dir" ] || return 0

  local _migrated=0

  # Check skills symlink
  if [ -L "$copilot_dir/skills" ]; then
    local _target
    _target=$(readlink "$copilot_dir/skills")
    if [ "${_target#"$source_dir/"}" != "$_target" ]; then
      rm -f "$copilot_dir/skills"
      echo "  migrated: ~/.copilot/skills (was → $_target)"
      _migrated=$(( _migrated + 1 ))
    fi
  fi

  # Check agents symlink
  if [ -L "$copilot_dir/agents" ]; then
    local _target
    _target=$(readlink "$copilot_dir/agents")
    if [ "${_target#"$source_dir/"}" != "$_target" ]; then
      rm -f "$copilot_dir/agents"
      echo "  migrated: ~/.copilot/agents (was → $_target)"
      _migrated=$(( _migrated + 1 ))
    fi
  fi

  # Remove ~/.copilot/ if empty after migration
  if [ "$_migrated" -gt 0 ]; then
    rmdir "$copilot_dir" 2>/dev/null && echo "  removed empty ~/.copilot/" || true
  fi
}

# Install the qa-skills freshness hook (bin/qa-skills-hook) into the user-level
# hook config of Claude Code, Codex and Copilot. Idempotent; never overwrites
# unparseable JSON; never fails the caller. Opt out with QA_SKILLS_HOOKS=off.
install_freshness_hooks() {
  local source_dir="$1"
  if [ "${QA_SKILLS_HOOKS:-on}" = "off" ]; then
    echo "  skipped freshness hooks (QA_SKILLS_HOOKS=off)"
    return 0
  fi
  if ! command -v node >/dev/null 2>&1; then
    echo "  [WARN] node not found — freshness hooks not installed"
    return 0
  fi
  node "$source_dir/lib/freshness/installHooks.mjs" --root "$source_dir" --home "$HOME" || \
    echo "  [WARN] some freshness hooks were not installed (see above)"
}
