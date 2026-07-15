# BCIN-8337 recall residual — fresh exhaustive-draft regeneration (2026-07-15)

**Verdict: recall residual remains OPEN — but materially improved.** The fresh full-pipeline
exhaustive-draft regeneration lifted deterministic recall **0.021 → 0.208 (2/96 → 20/96), a 10×
gain**, entirely from `Iterates:` declaration-expansion credit. The deterministic certification gate
(≥ 0.70) is **not** met, and the judge lane stays **untrusted** (calibration min-agreement 0.75 <
0.90 under ADR-0023), so combined recall cannot certify either. Deterministic ≥ 0.70 is **not
attainable for this feature via honest, source-driven declarations** because the golden's residual
taxonomy diverges structurally from the source-derived coverage spine (detail below); closing it
would require reshaping the spine to mirror the oracle's exact leaf strings — overfitting to the
answer key, which is declined.

## What ran

Regenerated a fresh BCIN-8337 QA plan through the **full exhaustive-draft orchestrator pipeline**
(`FQPO_EXHAUSTIVE_DRAFT=1`, `SUBAGENT_RUNTIME=claude`, `SPAWN_BRIDGE=orchestrator`,
`--feature-type "parity of Workstation"`, `--dry-run`), reusing the cached Phase 0–2 evidence and
re-running Phases 2.5 → 7 live. Branch: `feat/bcin8337-fresh-recall-regen` (off `main` @ `9f9932c0`).

- **Phase 2.5** routed T0 `parity-port` / legacy `Workstation`; the spine resolver enumerated
  **11 dimensions / 54 values** (10 lifted verbatim from the restored capability-matrix `## Capability
  matrix` block + `settings-persistence` from the interrogation-taxonomy backstop), 5 platform legs.
- **Phase 4a (exhaustive, 4 shards)** authored **74 candidate scenarios, 54 carrying `Iterates:`
  lines covering all 54 spine values.**
- **Phase 4c** compressed 3 pure-substitution groups (grid-position ×2, attribute-count) → the plan
  carries **48 `Iterates:` declaration lines** (merged groups list multiple values), still covering
  all 54 values.
- **Phase 4b / 4.5 / 5a / 5b / 6** grouped, XF-audited (3 APPLIED / 2 ALREADY_COVERED / 16 SKIPPED),
  reviewed (5a accept after a 2-round loop; 5b accept, Release = GO), and quality-refactored — every
  phase preserving all 48 `Iterates:` lines. Final plan: **78 scenarios, 48 `Iterates:` lines.**
- **Phase 7** promoted `qa_plan_final.md` (+ xmindmark/xmind), emitted `objects_to_create.json`
  (41 strategy objects), persisted BCIN-8337 → T1 `parity-port` in `references/parity-map.json`.

## Score (deterministic, stub grader — HANDOFF step 3)

```
LLM_GRADER_BRIDGE=stub node benchmarks/qa-plan-v2/run-eval.mjs --golden-oracle BCIN-8337 \
  --run-dir ../../output/qa-plan-orchestrator/BCIN-8337
```

| Metric | Value | Gate | Result |
| --- | --- | --- | --- |
| Deterministic recall | **20 / 96 = 0.208** | ≥ 0.70 | ❌ |
| Judge lane | untrusted (calibration 0.75 < 0.90) | — | ❌ dead |
| Combined recall | n/a (judge skipped in stub mode) | ≥ 0.70 | ❌ |
| `Iterates:` lines parsed | 48 / 48 (0 rejected) | — | ✅ |
| Committed-plan baseline (2026-07-12) | 2 / 96 = 0.021 | — | prior |

All 20 deterministic credits are `declaration-expansion` (no header/Figma credits this run — see note).

## Covered vs residual classification (denominator always 96)

**Covered (20, all `declaration-expansion`):**

| Count | Golden branch |
| --- | --- |
| 10 | `Sort Rows > metric data type` (Integer … HTML) |
| 10 | `Sort Columns [F] > Sort by metric > metric data type` (Integer … HTML) |

**Residual (76) by top-level golden branch:**

| Count | Branch | Why the declaration credit does not fire |
| --- | --- | --- |
| 26 | `Sort Rows` | grid-structure axis-combos (`attr in row, metric in col > both attr and metric in col > metric on top/middle/bottom [S]`), `attr number [S] > 1\|2\|3`, `metric number [S] > 1\|2`, `objects type > attribute > multi-form\|derived attribute\|consolidation\|dimension\|custom group` |
| 23 | `Sort Columns [F]` | same nested `grid structure` / `objects type` taxonomy under the column axis |
| 11 | `Platform` | `library > authoring\|consumption\|report\|modern grid`, `bi web`, `workstation > new/old report editor`, `iOS`, `Android` |
| 10 | `Hierarchical Sort` | subtotals, `sort on rows/cols`, `using different subtotal > avg\|maximun`, checkbox-persistence |
| 3 | `Xfunc` | `Incremental fetch`, `Outline > compact/standard [S]` |
| 1 | `I18n` | — |
| 1 | `UX design` | header Figma link (golden token `sPNeMQwFGXHjvGu9` ≠ seed token `YF5nKJMRHdacM77e`) |
| 1 | `SE design` | header Confluence design-doc link |

## Root cause of the residual (why 0.70 is not honestly reachable)

`declarationCredits` (`benchmarks/qa-plan-v2/lib/goldenOracle.mjs`) credits a golden leaf only when a
plan `Iterates:` declaration's `(base, value)` **normalize-equals** the leaf's `(second-to-last
segment, last segment)` — and, for sibling-repeated branches, the declaration's axis must appear in
the leaf's ancestors. The 20 `metric data type` leaves credit because the golden uses `metric data
type` **directly** as the dim segment (`Sort Rows > metric data type > Integer`), matching the
spine's `metric-data-type-rows/-columns` base.

The 76 residual leaves do **not** expose their dimension as a flat penultimate segment. They nest it
(`… > both attr and metric in col > metric on top [S]`, `… > objects type > attribute > multi-form`,
`… > using different subtotal > avg`), so the leaf's penultimate segment is a *structural* node
(`both attr and metric in col`, `attribute`, `using different subtotal`) and the value string is
oracle-specific (`metric on top [S]`, `multi-form`, `avg`). A source-driven spine that faithfully
lifts the capability matrix enumerates these as flat dimensions (`grid-metric-position`,
`object-type`, `hierarchical-variant`) with plain values (`top`, `custom-group`, `subtotal-avg`) —
correct coverage, but no textual `(dimSeg, value)` match. Bridging the gap means renaming spine
dimensions/values to the golden's exact nested strings, i.e. **overfitting to the oracle**, not
adding genuine coverage. Declined.

This reproduces the handoff's stated ceiling ("~20 deterministic … clearing 0.70 deterministic-only
is not guaranteed"): prior full-pipeline runs (2026-07-13/14) reached 47/96 combined but only ~20
deterministic. The judge lane that once lifted combined recall is dead until a new ADR recalibrates
it, so 0.208 is the operative, certification-relevant number.

## Disposition

- **OPEN residual, materially improved (0.021 → 0.208).** The regeneration objective (fresh
  exhaustive plan emitting `Iterates:` declarations, re-scored) is **complete**; the certification
  objective (deterministic ≥ 0.70) is **not met** and is not honestly attainable for this
  feature/golden pair without overfitting.
- No source-evidenced coverage fix was applied: the only change that would move deterministic recall
  is aligning spine dimension/value strings to the golden's nested taxonomy, which is overfitting,
  not source-driven coverage — so the HANDOFF step-4 "regen + re-score once" lever was intentionally
  not pulled.
- The genuine remediation is upstream: either (a) recalibrate the judge lane under a new ADR so
  combined recall can certify, or (b) evolve `declarationCredits` to credit nested-taxonomy golden
  leaves from flat source-driven declarations (a scorer change, not a plan change). Both are
  out of scope for a plan-regeneration run.

## Artifacts

- Plan: `output/qa-plan-orchestrator/BCIN-8337/qa_plan_final.md` (78 scenarios, 48 `Iterates:`) —
  snapshot: `eval-evidence/qa_plan_final-regen-20260715.md`
- Scored draft: `drafts/qa_plan_phase6_r1.md` — snapshot: `eval-evidence/qa_plan_phase6_r1-regen-20260715.md`
- Score bundle: `eval-evidence/golden_oracle_BCIN-8337-regen-20260715.json`
  (`recall.deterministic = 0.208`, `deterministic_covered = 20`, `residual_count = 76`)
- Run dir (gitignored): `output/qa-plan-orchestrator/BCIN-8337/`; legacy backup:
  `output/qa-plan-orchestrator/BCIN-8337.legacy-20260712-r1/`
