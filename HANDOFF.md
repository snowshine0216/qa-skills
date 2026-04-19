# Handoff Document
*Last updated: 2026-04-19 ~18:15 GMT+8*

## Goal

Fix `qa-skills update` so it no longer aborts or conflicts when the user has
locally edited the shared knowledge corpus. Model: `knowledge/domain/` and
`knowledge/operational/` stay as shared-corpus articles that anyone can edit
and share back via git; `_catalog.json` and `_index.md` become true derived
artifacts that regenerate on demand.

**Branch:** `claude/sweet-darwin-9b7a9d` (worktree)
**Base:** `main` at `733f12b`
**Local commits ahead of main:**
- `cf3301c` — spec
- (plan commit, no sha captured — latest on branch)

---

## Current Progress

### Design Phase — COMPLETED

Spec written and committed:
[docs/superpowers/specs/2026-04-19-qa-skills-knowledge-upgrade-design.md](docs/superpowers/specs/2026-04-19-qa-skills-knowledge-upgrade-design.md)

Clarifying questions resolved:
- **Ownership model:** Shared corpus, anyone edits any piece, edits flow back via `git commit/push`. Ruled out overlay/shipped-vs-user split because it breaks sharing.
- **Derived artifacts:** `_catalog.json` + `_index.md` are already documented as gitignored but are actually tracked — primary source of noise in `git status`.
- **Conflict policy:** Manual resolution by default (surface git conflict markers). `-X ours/theirs` available via raw git for power users; not exposed as flags.
- **FF vs rebase:** `--ff-only`, with clear guidance to run `git pull --rebase` manually if user has local commits.
- **Rebuild triggers:** lazy auto-rebuild in `retrieve` (missing or content_hash drift) + explicit post-pull reindex in `qa-skills update`.

### Planning Phase — COMPLETED

Plan written and committed:
[docs/superpowers/plans/2026-04-19-qa-skills-knowledge-upgrade.md](docs/superpowers/plans/2026-04-19-qa-skills-knowledge-upgrade.md)

**12 TDD tasks**, each red→green→commit with full code, exact commands, and expected output. Self-review confirmed spec coverage per-section and type consistency (`writeCatalogAndIndex` signature stable across Tasks 1-4; `_update()` logic stable across Tasks 7-9).

### Implementation Phase — COMPLETED

All 12 TDD tasks executed and merged. stash/pull/pop update flow, lazy catalog rebuild, catalogWriter DRY extraction, and bash integration tests are all in place.

---

## What Worked

- **Brainstorming via one question at a time** — narrowed on "shared corpus with edits" fast; avoided the trap of overlay/namespace restructuring which would have been heavier and lossy.
- **Separating signal from noise** — recognizing that two tracked files (`_catalog.json`, `_index.md`) account for most of the "dirty tree" pain meant the fix decomposes cleanly into (a) gitignore the noise, (b) fix git mechanics for the signal, (c) make retrieval self-healing.
- **Grounding the plan in existing code patterns** — the stash/pull/pop flow follows the existing `_update()` shape; lazy rebuild piggybacks on the existing `content_hash` staleness check at [wikiRetrieval.mjs:62-73](skills/strategy-knowledge/scripts/lib/wikiRetrieval.mjs:62); the atomic-rename write pattern already exists in [cmd-reindex.mjs](skills/strategy-knowledge/scripts/lib/cmd-reindex.mjs) and gets extracted.

## What Didn't Work / Ruled Out

- **Approach B: copy-on-write overlay** (`knowledge/shipped/` tracked + `knowledge/local/` gitignored). Breaks the "everyone can share edits back" property the user explicitly wanted. Rejected.
- **Approach C: auto-commit user edits to a `local-edits` branch + rebase pull.** Leaks branching-workflow complexity into a tool that isn't a dev environment. Rejected.
- **`git pull --ff-only` as the sole path with no escape hatch.** Would fail hard on users with local commits (the "share back" case). Mitigated by adding explicit FF-rejection handling that prints `git pull --rebase` guidance.
- **Auto-resolve strategies (`-X ours`/`-X theirs`) as flags on `qa-skills update`.** YAGNI — conflicting edits are real content disagreements; users can use raw git if they want a one-sided resolution.

---

## Next Steps

### Immediate (pick one):

**Option 1 — Subagent-driven execution (recommended):**
```
Use superpowers:subagent-driven-development
```
Dispatch a fresh subagent per task. Best for this plan because each task is small, TDD-loop-shaped, and easy to verify from a clean context.

**Option 2 — Inline execution:**
```
Use superpowers:executing-plans
```
Batch with checkpoints. Faster if you want to watch every task land in this session.

### Starting task

Task 1 — extract `writeCatalogAndIndex` helper. Pure I/O function, zero coupling to the rest of the system; safe first step.

### After implementation

- Run `npx vitest run` and `bash tests/qa-skills-upgrade-flow.sh` (Task 12 gate)
- Push branch + open PR against `main`
- Migration note: the `git rm --cached` commit means existing users' first `qa-skills update` will untrack the two files in their working tree; lazy rebuild regenerates them on next retrieve. No manual migration required.

---

## Key Files & Locations

### Created this session

- [docs/superpowers/specs/2026-04-19-qa-skills-knowledge-upgrade-design.md](docs/superpowers/specs/2026-04-19-qa-skills-knowledge-upgrade-design.md) — 173 lines, spec
- [docs/superpowers/plans/2026-04-19-qa-skills-knowledge-upgrade.md](docs/superpowers/plans/2026-04-19-qa-skills-knowledge-upgrade.md) — 12-task plan

### Files that will be created during implementation

- `skills/strategy-knowledge/scripts/lib/catalogWriter.mjs` — atomic writer
- `skills/strategy-knowledge/scripts/test/catalogWriter.test.mjs`
- `skills/strategy-knowledge/scripts/test/wikiRetrieval.lazyRebuild.test.mjs`
- `tests/qa-skills-upgrade-flow.sh` — end-to-end bash integration

### Files that will be modified

- `.gitignore` — add `knowledge/_catalog.json`, `knowledge/_index.md`
- `skills/strategy-knowledge/scripts/lib/cmd-reindex.mjs` — delegate write logic
- `skills/strategy-knowledge/scripts/lib/wikiRetrieval.mjs` — lazy rebuild on missing/stale (currently only warns)
- `bin/qa-skills` — rewrite `_update()` with stash/pull/pop + post-pull reindex
- `bin/qa-skills.test.mjs` — new describe block for update flow
- `skills/strategy-knowledge/CHANGELOG.md` — behavior change note

### Untracked (one-time in Task 5)

- `knowledge/_catalog.json` — `git rm --cached`
- `knowledge/_index.md` — `git rm --cached`

---

## Context & Notes

### Environment

- **Worktree:** `/Users/xuyin/Documents/Repository/qa-skills/.claude/worktrees/sweet-darwin-9b7a9d`
- **Branch:** `claude/sweet-darwin-9b7a9d`
- **Node 22 required** (nvm): `source "$HOME/.nvm/nvm.sh" && nvm use 22`
- **Test runners:** `npx vitest run <path>` for a single vitest file; `bash tests/<name>.sh` for bash tests
- **Auto mode is on** — user expects autonomous execution with minimal interruption

### Architectural decisions baked into the plan

1. **Derived artifacts untracked, never trusted.** Lazy rebuild in `retrieve` is the authority; git tracking state is ignored for correctness.
2. **Stash absorbs the migration.** When the `git rm --cached` commit lands, any user's locally modified `_catalog.json`/`_index.md` goes into the stash push; after pull, the files are untracked in HEAD + gitignored, so stash pop restores them silently.
3. **`return 0` on stash-pop conflict.** The pull itself succeeded — the user just needs to resolve article content. Exit 0 with warning to avoid confusing the conflict as a tooling failure.
4. **Post-pull reindex is non-fatal.** Printed warning but doesn't abort — lazy rebuild handles the degenerate case.

### User preferences observed

- Terse replies (`yes`, `ok`, `go ahead`, letter-only option picks). Match that tone; don't over-explain.
- Auto mode is on — user expects autonomous work.
- User is thinking about the multi-user shared-knowledge lifecycle, not just their own install. Solutions must preserve the "everyone can edit and share" property.

### Upstream pointers worth re-reading before Task 7

- Current `_update()` at [bin/qa-skills:446-485](bin/qa-skills:446) — the hard-abort guard at line 450-453 is what's being replaced.
- Existing `git status --porcelain` pattern used in the guard — reuse in the new dirty-check condition.
- Existing `VERSION_FILE` read path at [bin/qa-skills:9](bin/qa-skills:9) — preserved in the rewrite.

### Restart phrase for the next session

> *"Continue from HANDOFF.md — implement the knowledge-upgrade plan via subagent-driven-development, starting with Task 1."*
