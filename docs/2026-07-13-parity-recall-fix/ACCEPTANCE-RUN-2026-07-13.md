# Acceptance run — BCIN-8337 — 2026-07-13/14 (item 005, git-of-record)

Item 005's live acceptance re-run of the golden-oracle recall/dup/size gates, per
`docs/2026-07-13-parity-recall-fix/items/005-spec.md` and `items/005-plan.md`. Does **not**
overwrite the 2026-07-12 acceptance record referenced in
`docs/2026-07-11-qa-plan-structural-coverage/items/001-implementation-summary.md` §6 — that stays
as prior history. Full working narrative (raw numbers, phase trace, defect details):
`output/qa-plan-orchestrator/BCIN-8337/eval/ACCEPTANCE-RUN-2026-07-13.md` (gitignored run tree).

## Run

BCIN-8337 (Advanced Sort Editor — column-axis metric sort, Library Report, 26.08) regenerated
end-to-end (`SPAWN_BRIDGE=orchestrator`, `FQPO_EXHAUSTIVE_DRAFT=1`, real spine-resolver + drafting
+ review + XF-audit), inputs held identical to 2026-07-12 (same Confluence page, same Jira ticket
+ children, same Figma URL — CDP unreachable, same as 2026-07-12). Terminal:
`=== QA Plan Orchestrator Complete: BCIN-8337 ===`. Final plan: **89 scenarios / 69,717 bytes**
(scorer-measured; the rendered `qa_plan_final.md` is 70,334 bytes with header/table wrapper).

Three live orchestrator defects were found and fixed with TDD while driving this run (full suite
green after each — 684 files / 6,607 tests, bash 83/83): a coverage-preservation false-positive on
a legitimately retitled scenario, an artifact-inventory check that summed two orthogonal table
axes, and a spine-coverage check that couldn't recognize the primary platform surface via its
`Applies to:` line. Commits `239faf65`, `b8c1c192` on `claude/parity-recall-fix-005`. Details:
`docs/2026-07-13-parity-recall-fix/items/005-notes.md`.

## Q1 gates

| Gate | Value | Threshold | Verdict |
|---|---|---|---|
| Recall (`recall.combined`) | **0.490** (47/96) | ≥ 0.70 | **MISS** |
| Duplicates (`duplicateRate`) | 0 | < 0.05 | **PASS** (trusted) |
| Size (`size.bytes`) | 69,717 | ≤ 60,667 | **MISS** |

## Recall — split numbers

```
total_golden_leaves:     96
deterministic_covered:   20   (0.2083)
judge_covered:           27   (0.2813)
residual_count:          76
combined:                47/96 = 0.4896
```

**Judge trust state:** calibration agreement **0.75** on the 19+5 hand-labeled calibration leaves,
below the 0.90 trust threshold → **`untrusted: true`**. The recall figure is reported honestly and
is not certified — same gate discipline as 2026-07-12 (which scored `untrusted` at 0.684
agreement). This run improves calibration agreement (0.684 → 0.75) and combined recall
(8.3% → 49.0%, +40.7 points) but crosses neither the trust threshold nor the 0.70 recall gate.

Duplicate check: 203 candidate pairs (post-4c compress, `overlapRatio ≥ 0.6`), all 203
independently judged **distinct** — 0 true duplicates.

## G6 disposition — SHIP HONEST + FILE RESIDUAL

Recall missed the gate, so RD-1 branch 1 governs. Its own fallback (criterion 2) sanctions this:
*"if still < 0.70 [after the one allowed adjustment round], ship the honest number + file the
residual — an honestly-recorded below-target `combined` (split shown, judge trust stated, residual
filed) is a PASS."*

Before invoking that fallback, the 49 residual misses were classified (both judges searched the
full plan text, not a keyword match, before marking anything missed): the large majority are
already-documented, already-reviewed scope exclusions — the pre-existing row-axis grid-structure
matrix (regression-containment only, per the design doc's own stated scope), and permutations the
phase5b checkpoint review already logged as reviewed/risk-accepted deferrals (middle-header
position, column-axis hierarchical functions, several platform legs). One RD-1-approved lever
(per-axis dimension-id split for `object-type`, mirroring the existing `metric-data-type` split)
could plausibly recover ~4-6 leaves — far short of the 21-point gap, and the runbook's own lever
scope note ("matcher normalization... cannot rebase the trust gate") applies equally here: no
approved lever touches the `untrusted` calibration result.

Given the one allowed adjustment round costs a full pipeline re-run (fresh run dir, phases 0–7
again), the operator was asked directly and confirmed: **skip the re-run, ship the honest number,
file the residual.** The object-type per-axis-id split is filed as a named follow-up (not applied
this round) — see `TODOS.md`.

## Refine-leg (RD-3) — blocked-again, 2026-07-12 PASS carried

Figma CDP unreachable in this headless environment (phase 0.5 `cdp-unreachable`), identical to
2026-07-12 — the regen finalized PROVISIONAL (`figma-pending` banner) as designed. Recorded
**blocked-again**, carrying forward the **2026-07-12 operator-authenticated PASS** (0 new
duplicates via an authenticated `claude-in-chrome` capture) as the standing evidence. Not
fabricated for this run.

## `;`-sanitize follow-up — CLOSED (not open)

Item 001's spine-value sanitizer shipped and is wired ahead of `validateSpineShape` (drift-verified
byte-identical to plan). Mechanically confirmed this run: 0 `;` characters in any
`coverage_spine.json` dimension value or platform_matrix token. Recorded **CLOSED**, not re-filed.

## §8.1 telemetry row

```json
{
  "candidate_count": 72,
  "compressed_count": 67,
  "band": "pass",
  "budget": 108,
  "formula": "f = ledgerRows + spineDimensionValues (placeholder, §8.1)",
  "computed_at": "2026-07-13T17:46:31.616Z"
}
```
Location: `task.json.priority_budget_diagnostic` + `run.json.priority_budget_diagnostic` (mirror)
in the run directory (gitignored `output/` tree — this run's real data point, replacing the prior
`null` value from the legacy canonical run).

## Deviations

- `qa-wiki-compiler` (agent type) is Write-only (no Read/Bash), so the file-indirection dispatch
  pattern used for every other phase agent produced a degraded wiki article on first try (a
  gitignored `knowledge/raw/` draft, never promoted — `STRATEGY_KNOWLEDGE_AUTO_PROMOTE=false`).
  Left as-is; follow-up filed to inline the task directly in future dispatches.
- Phase 6's agent omitted the manifest's completion-signal file on its first pass (wrote the draft
  + quality_delta but not `phase6_output_r1.md`); resolved via a follow-up message to the same
  agent rather than a fresh re-dispatch.

Full defect root-causes, phase-by-phase trace, and missed-leaf detail: see the working narrative
and `items/005-notes.md`.
