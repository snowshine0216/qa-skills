#!/usr/bin/env bash
# Point this clone's hooks at the tracked .githooks/ directory.
#
# Run once per machine: `npm run hooks:install`. core.hooksPath lives in
# .git/config, which is shared by the main checkout and every linked worktree,
# so one install covers all of them.
#
# THE WORKTREE OVERRIDE IS THE WHOLE REASON THIS IS A SCRIPT. Git resolves
# core.hooksPath from the WORKTREE scope first when extensions.worktreeConfig is
# on, and this repo's worktree tooling writes an absolute
# `core.hooksPath = <main>/.git/hooks` into each linked worktree's
# config.worktree. That value wins over anything `git config core.hooksPath`
# writes, so a one-line installer reports success and the hook never fires —
# the silent-success failure this repo keeps finding in other tools. Cleared
# here, and the effective path is printed so the claim is checkable rather than
# asserted.
set -uo pipefail

cd "$(git rev-parse --show-toplevel)" || exit 1

if git config --worktree --get core.hooksPath >/dev/null 2>&1; then
  echo "hooks: clearing a worktree-scoped core.hooksPath that would override the repo setting"
  git config --worktree --unset-all core.hooksPath 2>/dev/null || true
fi

git config core.hooksPath .githooks || exit 1

effective="$(git rev-parse --git-path hooks)"
echo "hooks: core.hooksPath = $(git config --get core.hooksPath)"
echo "hooks: effective hooks directory = ${effective}"

# Both spellings are the same place: git echoes the configured value back
# verbatim, so a relative setting stays relative here and an absolute override
# (what the worktree tooling writes) comes back absolute.
case "${effective}" in
  .githooks | */.githooks) echo "hooks: pre-push is active." ;;
  *)
    echo "hooks: REFUSED TO CLAIM SUCCESS — the effective directory is not .githooks." >&2
    echo "hooks: something else is setting core.hooksPath; check 'git config --show-origin --get-all core.hooksPath'." >&2
    exit 1
    ;;
esac
