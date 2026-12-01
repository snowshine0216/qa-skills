# Upgrade prompts come from runtime hooks and commits behind main; blocking comes from a hand-raised MIN_VERSION

## Status

Accepted, 2026-12-01 (owner, in chat: "hook for copilot, codex, and claude", "accept", "A", "approve").
Spec: [SPEC.md](../2026-12-01-skill-freshness/SPEC.md).

## Context

Users ran stale installs without knowing it:

- `bin/qa-skills-update-check` compared `VERSION`, which changes only on a hand-made `chore: bump` commit. The last
  bump was v1.21.0 on 2026-11-04; about 150 PRs merged after it, and nobody was prompted for a month.
- The prompt was a "BLOCKING REQUIREMENT" paragraph in `SKILL.md` preambles, which a model can skip, and 19 of 36
  skills had no preamble at all.
- The check exited silently when `gh` was missing or not logged in.
- Knowledge written by `collect`/`compile` into the main checkout's `knowledge/` had no path back upstream.

## Decision

1. **Prompt on commits, not versions.** `bin/qa-skills-update-check` compares the install's `HEAD` with
   `origin/main` (fetched at most hourly) and reports `UPGRADE_AVAILABLE <local> <remote> <n>`. Ahead or equal is
   silent; a failed fetch says `UPDATE_CHECK_FAILED`. `VERSION` stays a manual release label.
2. **Deliver through runtime hooks, not skill text.** `bin/qa-skills-hook <claude|codex|copilot> <event>` injects
   the notice as context: Claude Code and Codex on `SessionStart` and `UserPromptSubmit`, Copilot on
   `sessionStart` only (Copilot drops `userPromptSubmitted` output). `setup` and `qa-skills link` install it
   user-level; Codex/Copilot only when `~/.codex` / `~/.copilot` exists. `qa-skills snooze` hides a notice for a
   day; `QA_SKILLS_HOOKS=off` disables them.
3. **Block only below origin/main's `MIN_VERSION`.** Every `skills/*/scripts/run.sh` sources
   `lib/freshness/minVersionGate.sh` and exits 3 when the local `VERSION` is below the `MIN_VERSION` that
   `qa-skills-update-check` last read from `origin/main` (recorded in `$QA_SKILLS_HOME/remote-min-version`). The
   local `MIN_VERSION` file is not used: in a stale checkout it is as old as `VERSION`. The owner raises
   `MIN_VERSION` by hand, together with `VERSION`, only for changes that break older installs (schema, output
   layout, a removed command). Snooze never bypasses it.
4. **Knowledge goes back as a PR.** `strategy-knowledge contribute` secret-scans pending `knowledge/` files,
   commits only them on a `knowledge/<user>-<stamp>` branch built in a temporary worktree, and opens a PR with the
   reviewers in `skills/strategy-knowledge/config/knowledge-contribute.json` (the owner). The hook and
   `qa-skills update` prompt for it.
5. **`skills/qa-skills-upgrade/` and the update-check preambles are removed.**

## Consequences

- Every merge to main reaches users at their next session; no release bump is needed to prompt.
- Hooks can be off (Codex feature flag, user opt-out, a runtime that skips them). Then nothing prompts, and the
  gate only knows the upstream minimum from the last time `qa-skills-update-check` ran (hook, `qa-skills`
  banner, or `qa-skills update`). A user who never runs any of them is not blocked.
- The prompt-submit hook never fetches; only session start does, at most once an hour.
- Codex asks the user once to trust a newly installed hook.
- Raising `MIN_VERSION` is now part of shipping a breaking change; forgetting it means old installs run
  unblocked (same as before this ADR).

## Revisit when

- Users report prompt fatigue (consider prompting only after N commits or a day of age).
- A runtime adds or removes context injection on prompt submit.
