# Work log — parity recall residual follow-up (autodev, plan mode)

Durable, resumable evidence trail. This file lives in the autodev run dir (committed).
Root `HANDOFF.md` is the operational handoff (gitignored).

## Task 0 — Preflight (2026-07-14)

- **Feature branch:** `autodev/parity-recall-residual-followup` (off `main`, dirty state preserved).
- **HEAD at start:** `e110e129ca5269419b0d551a953d473691b07624` (the approved plan commit).
- **Design commit reachable:** `3ac810f5` ✓ (`docs(qa-plan-orchestrator): finalize recall residual design`).
- **Node:** `v25.8.1` (repo min 22).
- **Golden digest:** `shasum -a256 goldens/BCIN-8337.xmind` =
  `25868a310de653e430063f347682e38e9b0ffe665c17a2b631ecba6d6124da6a` — **matches** the design's pinned
  `golden_sha256`. Golden is unmodified.
- **ADR next number:** `0023` (last committed = `0022`).
- **CONTEXT.md glossary anchors:** `Golden oracle` (L262), `Calibration replay` (L296), `Split recall` (L324,
  currently `bundle_version: 2`).
- **`goldenOracle.mjs`:** 707 lines / 35 KB — already over the 200-line ideal; plan mandates extraction
  before adding (Task 4 → `calibrationReplay.mjs`).
- **No `audits/` dir and no `calibrationReplay.mjs` yet.**

### Protected concurrent dirty state (preserved, never staged by this delivery)

```
 D knowledge/domain/advanced-sort-editor-column-axis-metric-sort-library-report-BCIN-8337.md
 M knowledge/domain/capability-matrix-advanced-sort.md
M  skills/strategy-test/SKILL.md
M  skills/strategy-test/domain-skills/library/README.md
A  skills/strategy-test/domain-skills/library/create-snapshot.md
M  skills/strategy-test/domain-skills/library/dashboard-authoring/README.md
A  skills/strategy-test/domain-skills/library/dashboard-authoring/selector-catalog.md
M  skills/strategy-test/domain-skills/library/subscriptions.md
?? knowledge/domain/advanced-sort-editor-column-axis-metric-sort-library-report-BCIN-8337.md.archived-20260714
```

### Baseline test run (plan Task 0 step 5) — **INHERITED RED**

`npm run test:vitest -- <6 baseline files>` → **5 failed | 122 passed (127)**; 2 failed files, both in
`scripts/test/spineResolverInputs.test.mjs`. All 5 failures trace to the **concurrent owner's uncommitted
rewrite** of `knowledge/domain/capability-matrix-advanced-sort.md`:

- The owner repurposed the file from a machine-liftable BCIN-8337 capability matrix into a consolidated
  three-feature domain article (BCIN-8729 + BCIN-8038 + BCIN-8337), retitled, `status: draft → reviewed`,
  and **deleted the entire `## Capability matrix` `id:/values:/axes:` stanza block**.
- `parseCapabilityMatrixStanzas(REAL_ARTICLE_PATH)` therefore no longer finds `metric-data-type` with
  `axes: rows|columns`, so `expandPerAxisDimensions` and the real-article read tests fail.

**These 5 failures are NOT caused by this delivery.** They are pre-existing, owned by active concurrent
article-consolidation work. This delivery must not restore the deleted stanzas (that would overwrite the
owner). Consequence for scope: **Task 9 (coverage round-1 article axes) is blocked/paused** per the plan's
"If ownership is still active, pause only that edit; the audit and calibration tasks can proceed."

## Scope decision for this autonomous session

| Plan task | State | Reason |
|-----------|-------|--------|
| 0 Preflight | ✅ done | evidence above |
| 1 Scope audit (review-only) | ▶ do now | independent, test-only + JSON |
| 2 ADR 0023 + CONTEXT.md | ▶ do now | docs |
| 3 Dispatch-receipt primitives | ▶ do now | new pure module |
| 4 Schema-2 manifests | ▶ do now | goldenOracle + extraction |
| 5 Bundle v3 scoring | ▶ do now | goldenOracle + calibrationReplay |
| 6 Calibration diagnostic | ▶ do now | new pure module + wiring |
| 7 Coverage firewall + ledger | ▶ do now | new pure modules + CLI |
| 8 Live calibration run | ⏸ operator | needs live judge dispatch (six trials) |
| 9 Coverage round 1 (article) | ⏸ blocked | active concurrent article ownership |
| 10 Fresh score + round 2 | ⏸ operator | needs live recall dispatch; depends on 8/9 |
| 11 Acceptance close-out | ⏸ operator | depends on 8/9/10 live evidence |

Tasks 1–7 are the full deterministic contract layer (judge-trust repeatability + golden-information
firewall). They leave the live acceptance ready for an operator dispatch cycle. Overall recall residual
stays **open** (design G6 / branch outcome #3) until the live tasks run.

## Concurrent activity observed mid-run (2026-07-14, during Tasks 2/3)

While committing Task 2/3, TWO NEW staged files appeared under the protected `skills/strategy-test/` tree
that were NOT in the Task 0 snapshot:
`skills/strategy-test/domain-skills/library/list-view-multiselect.md`,
`skills/strategy-test/domain-skills/library/notification-aria.md` (both BCIN-8729/8038 multi-select +
notification topics, matching the consolidated capability article). This confirms the concurrent article
owner is **actively editing the working tree in parallel right now** — reinforcing the Task 9 pause and
the need to re-verify `git status --short` before EVERY commit and never `git add -A`.

## Commit log (feature branch `autodev/parity-recall-residual-followup`)

- `014caf39` chore(autodev): scaffold run dir
- `b1de591a` test(qa-plan-orchestrator): lock full BCIN-8337 audit scope — Task 1
- `32ea846d` docs(qa-plan-orchestrator): define three-trial judge trust contract — Task 2
- `79b4a250` feat(qa-plan-orchestrator): validate judge dispatch identity — Task 3
