# Cluster E — worktree `.env` fallback + pre-flight Chrome/computer-use probes

**Sources:** `output/qa-plan-orchestrator/BCDA-9155/problems_log.md` P1, P2, P3; `improvement_suggestions.md` #6 and #10.
**Subsystem:** infra / pre-flight. **Severity:** significant (E.1) + minor (E.2).

This plan bundles two related infra fixes that share a theme — making cold-start runs not blow up. They touch different files; they are merged here because both belong to the orchestrator's pre-flight surface and ship cleanly as one PR.

## Executive summary

**Problem.**
- **E.1** Phase 0 errored on first run because the worktree had no `.env`. The current chain in `skills/jira-cli/scripts/lib/jira-env.sh:13-20` walks: skill-folder `.env` → repo-root `.env` → `~/.qa-skills/.env`. From inside a worktree, "repo root" is the worktree root, not the main checkout — so the main repo's `.env` is invisible.
- **E.2** `mcp__Claude_in_Chrome__list_connected_browsers` returned `[]` (extension not connected) and `mcp__computer-use__request_access` timed out at 300s. Both are agent-side MCP tools and cannot be probed from a Node script. They blocked the screenshot path until P14 (playwright-cli + CDP attach) provided a workaround. The orchestrator has no documented pre-flight for these.

**Fix in one line.**
- **E.1** Add a worktree-aware fourth candidate to `jira_env_file()` — when running from a worktree, detect the main checkout via `git rev-parse --git-common-dir` and check `<main>/.env`.
- **E.2** Document a 5-second pre-flight probe sequence in the orchestrator's startup checklist; on failure, log the canonical fallback path and continue without timing out.

**Files touched.**
- `skills/jira-cli/scripts/lib/jira-env.sh:13-20` — extend the fallback chain with the worktree-aware step.
- `skills/jira-cli/tests/jira-env-worktree.sh` (new) — bash test for the worktree fallback.
- `skills/qa-plan-orchestrator/references/ux-evidence-preflight.md` (new) — document the probe sequence (Chrome MCP → computer-use → playwright-cli + CDP attach → figma-sub-agent-only).
- `skills/qa-plan-orchestrator/SKILL.md` — add a `## Pre-flight` section linking to the new reference doc.
- `skills/qa-plan-orchestrator/scripts/test/skillMd.preflight.test.mjs` (new) — assert the SKILL.md `## Pre-flight` section is present and references the MCP tools by name.

**Acceptance criteria.**
- [ ] `tests/jira-env-worktree.sh` passes (worktree without local `.env` resolves to main checkout's `.env`).
- [ ] BCDA-9155-style cold-worktree run reaches Phase 0 without the operator copying `.env` manually.
- [ ] `SKILL.md` `## Pre-flight` section is present and links to `ux-evidence-preflight.md`.
- [ ] First-run on a machine where the Chrome extension isn't installed logs a single "UX evidence will rely solely on the figma sub-agent" line within 5 seconds — no 300s timeout.

**Out of scope.**
- Auto-installing the Chrome extension.
- Building a generic MCP-availability discovery framework.
- Any change to `~/.qa-skills/.env` resolution (already works).

## E.1 — worktree `.env` fallback (significant)

### Approach

Single-step bash change in `jira-env.sh`. The new candidate sits between the existing repo-root and `~/.qa-skills` candidates, so existing chains keep working unchanged.

```sh
[ -f "$JIRA_ENV_FILE" ] || {
  local common_dir main_root
  common_dir=$(git -C "$script_dir" rev-parse --git-common-dir 2>/dev/null) || common_dir=""
  if [[ -n "$common_dir" ]]; then
    # `git -C $X rev-parse --git-common-dir` returns a path relative to $X
    # when not absolute, so resolve it against $script_dir.
    if [[ "$common_dir" != /* ]]; then
      common_dir="$script_dir/$common_dir"
    fi
    main_root=$(cd "$common_dir/.." && pwd 2>/dev/null) || main_root=""
    [[ -n "$main_root" && -f "$main_root/.env" ]] && JIRA_ENV_FILE="$main_root/.env"
  fi
}
[ -f "$JIRA_ENV_FILE" ] || JIRA_ENV_FILE="${QA_SKILLS_HOME:-$HOME/.qa-skills}/.env"
```

### TDD step list (E.1)

1. **RED** — add `skills/jira-cli/tests/jira-env-worktree.sh`: bash test that
   1. `git init`s a temp repo,
   2. writes a sentinel `.env` in the main repo,
   3. creates a worktree without one (`git worktree add`),
   4. sources `jira-env.sh` from the worktree's perspective,
   5. asserts `jira_env_file` returns the main-checkout `.env` path.
2. **GREEN** — modify `jira_env_file()` per the snippet above.
3. **REFACTOR** — add a one-line comment in `jira-env.sh` documenting the four-step lookup order: skill `.env` → repo `.env` → worktree-main `.env` → `~/.qa-skills/.env`.

## E.2 — Pre-flight Chrome MCP + computer-use probes (minor, documentation-only)

### Approach

These probes happen inside the agent's MCP tool space, not in the orchestrator's Node script — so this fix is documentation-driven. The orchestrator's `## Pre-flight` instruction tells the agent to run a quick probe with a short timeout and fall back gracefully.

The reference doc captures the canonical fallback ladder:
1. `mcp__Claude_in_Chrome__list_connected_browsers` (≤ 5s)
2. `mcp__computer-use__request_access` for Chrome (≤ 30s, not 300s)
3. `playwright-cli ... attach --cdp=chrome` (the P14 workaround)
4. Figma sub-agent only (canonical evidence path; never blocks the run)

### TDD step list (E.2)

1. **RED** — add `scripts/test/skillMd.preflight.test.mjs`: assert `SKILL.md` contains a `## Pre-flight` heading and that the section text references both `mcp__Claude_in_Chrome` and `mcp__computer-use` along with a short-timeout instruction.
2. **GREEN** — write the `## Pre-flight` section in `SKILL.md`; create `references/ux-evidence-preflight.md` with the four-step ladder.
3. No runtime code change — probes happen in agent tool calls.

## Approaches considered (cluster as a whole)

- **A. Bundle E.1 + E.2 as one plan (recommended).** Both are pre-flight infra; one PR covers cold-start UX. ⊕ Single regression test surface for "fresh-worktree run".
- **B. Split into two plans.** ⊖ Twice the bookkeeping for two ~1-day fixes.

## Regression coverage

- Existing `jira-cli` resolution paths (skill-folder `.env`, repo-root `.env`, `~/.qa-skills/.env`) must still resolve correctly when present — the new candidate only fires when prior candidates miss.
- Existing SKILL.md headings and structure must be preserved; the new `## Pre-flight` section is additive.

## Rollout

1. Land E.1 (jira-env.sh + bash test) first; trivial change, immediate cold-start unblocking.
2. Land E.2 (SKILL.md + reference doc + test) second.
3. Manual verification: from a fresh `git worktree add` with no local `.env`, run `bash skills/jira-cli/scripts/jira-run.sh me` and confirm authentication works.
