# MASTER-PLAN — qa-browser-test Phase 2 (oracle + persistence + issue-filing)

**Mode:** backlog
Project type: non-web   <!-- pure Node ESM library modules + vitest; no browser surface → post-ship verifier is /verify, not /qa -->
**PR shape:** A   <!-- user chose per-item PRs + final PR (Mode A) -->
**Items:** 3 (001 persistence probe · 002 C1 oracle · 003 issue-filing)
**Item order:** 001, 002, 003   <!-- dependency-locked: smallest/independent first; schema producer (002) before consumer (003) -->

## Branch strategy

- Base (protected, no merge opt-in): `main`
- Synthesized feature branch: `autodev/qa-browser-phase2-oracle-feature` (cut off `main`)
- Item sub-branches: `claude/qa-browser-phase2-oracle-001` … `-003` (each cut off the feature branch)
- Item PRs: `claude/qa-browser-phase2-oracle-00N` → `autodev/qa-browser-phase2-oracle-feature`
- Final PR (Phase 3, opened not merged): `autodev/qa-browser-phase2-oracle-feature` → `main`

`main` is protected and the invocation contained no opt-in, so autodev opens the final PR and leaves
it for the user to land. URL recorded to `final-pr.md` at close-out.

## Authoring-phase adaptation (documented deviation from backlog defaults)

The input is the **R4 reviewed design spec** (4 review rounds; Phase 1 validated against BCED-4819).
CLAUDE.md: *"If the plan has been reviewed and approved, proceed directly to implementation. Do not
re-enter plan mode unless explicitly asked."* autodev instruction-priority: user instructions this
turn override skill defaults. Accordingly:

| Phase | Backlog default | This run | Rationale |
|-------|-----------------|----------|-----------|
| spec | Opus `brainstorming` per item | ⏭️ SKIPPED — spec **pre-authored** by extracting design §6.x into `items/00N-spec.md` | The R4 design IS the item-level spec; re-brainstorming reviewed intent risks drift |
| grill | Opus `grill-with-docs` auto-accept | ⏭️ SKIPPED — no `items/00N-grill.md` | Re-grilling reviewed intent risks rewriting it; repo uses run-dir docs + TODOS.md, not `docs/adr/**` |
| plan | Opus `writing-plans` (dispatch) | ✅ **authored inline by the Opus orchestrator** → `items/00N-plan.md` | Orchestrator is confirmed Opus (`claude-opus-4-8`); the Opus-dispatch exists only to protect a Sonnet orchestrator. Orchestrator holds the full design + 3 deep code explorations → strictly better context than a fresh subagent |
| impl | Sonnet `subagent-driven-development` | ✅ RUNS (Sonnet) — ENTRY dispatch per item | unchanged |
| drift | in-prompt (no skill) | ✅ RUNS (Sonnet) | unchanged |
| ship | `/ship` | ✅ RUNS — opens PR + docs + inline review | unchanged |
| verify | `/verify` (non-web XOR) | ✅ RUNS (Sonnet) — `items/00N-verify.md` | unchanged |
| pr-review | `/code-review` on the PR | ✅ RUNS (Sonnet) — `items/00N-pr-review.md` | unchanged |
| fix | Sonnet triage | RUNS only if a post-ship verdict FAILs | unchanged |
| merge | `gh pr merge --squash --delete-branch` | RUNS after pre-merge gate (into the **feature** branch, non-protected) | unchanged |

**Every downstream quality gate is unchanged.** The adaptation only short-circuits the two authoring
phases the user already completed (and had reviewed) in the design doc.

## Per-item loop exit contract

Three post-ship verdicts must be PASS / PASS-WITH-NITS:
- `items/00N-verify.md` (non-web — `/verify`)
- `items/00N-review.md` (captured inline by `/ship` steps 8+9)
- `items/00N-pr-review.md` (`/code-review` on the open PR)

Plus `items/00N-drift.md` PASS and `items/00N-ship.md` present. `items/00N-grill.md` does NOT exist
(grill skipped — see adaptation table). No retry budget — environmental stops only.

## Validation note (Plan D dependency — out of scope, documented)

Phase 2's full validation protocol (design §13: T1 CI trace-replay for C1 logic, T2 live-golden
≥5/6 recall, T3 holdout) depends on **Plan D's eval harness** (still the stub `benchmarks/adapter.mjs`,
stages 6–9 excluded) + a **pinned live defective MSTR build**. Neither is in this environment.

→ Phase 2 items here are validated by their **unit tests (strict TDD)** + `/verify` smoke + the
existing full vitest regression. The eval-protocol bars (T1 green / T2 recall) are explicitly deferred
to a Plan D + live-env session and noted in PROGRESS close-out. This matches the design's own phasing
(the eval harness is a separate Plan D deliverable).

## Environment notes

- Test runner: vitest 3.1.1 (`npx vitest run <file>`); repo `npm test` also runs bash/bats suites.
- `gh` 2.88.1 logged in as `xuyin_mstr` (github.com); remote `git@github.com:xuyin_mstr/qa-skills.git`.
- `/ship`, `/code-review`, `/verify` confirmed available.
- Orchestrator shell node is **v20.20.2**; `.nvmrc` pins **22**. Impl subagents MUST `nvm use 22`
  (or restrict to v20-safe APIs: `URL`, `node:crypto`, `node:fs/promises`). Prior Phase-1 modules
  already follow this.
- **gitignore footgun** (`gitignore-scripts-dir` learning): after impl, `git status` must confirm new
  `skills/*/scripts/lib/*.mjs` files are tracked; use `git add -f` if a new file is silently ignored.
