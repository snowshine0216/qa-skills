# MASTER-SPEC — parity-recall-fix

Mode: **backlog** (5 items, each with its own title/goal and a per-item "worktree branch → TDD → ship via PR" mandate from the source plan).
Source input: `docs/superpowers/specs/2026-07-13-parity-capability-matrix-recall-fix-plan.md` (approved + grilled 2026-07-13; all decisions resolved — G1–G6, D1–D6, Q1–Q4).
Run goal: close the golden-oracle spine-dimension recall gap (8/96 on BCIN-8337, UNTRUSTED) structurally — knowledge enhancement + pipeline inversion + deterministic oracle credit — targeting ≥70% combined recall, dup <5%, final size ≤ 60,667 B.

## IN-scope items

| id | Title | One-line goal |
|----|-------|---------------|
| 001 | Parity capability-matrix knowledge lane | Author `capability-matrix-advanced-sort` article from legacy sources (never the golden xmind), populate `parity-map.json`, plumb capability-matrix + wiki knowledge + local sibling-plan fetches into the phase-2.5 resolver prompt, add `HALT_ROUTING_UNCONFIRMED` conditional gate (G4), sanitize `;` from emitted spine values. Fixes Loss 1 (~60 leaves). |
| 002 | Mechanical spine-completeness contract | `taxonomy_dispositions[]` + `source_accounting` blocks enforced by `validateSpineShape` (`runPhase2_5.mjs`); `SPINE_PARITY_EVIDENCE_MISSING` warning when parity routing has no capability evidence. Turns silent source skips into validation errors. |
| 003 | Pipeline inversion: exhaustive 4a → new 4c compress → budget as diagnostic | Behind `FQPO_EXHAUSTIVE_DRAFT=1`: 4a exhaustive value-only per-axis drafting (G1/G3, sharded by ledger section), new 4c compress phase between 4a and 4b (steps-identical rule G2; `qa-compress` agent on the qa-refine-diff pattern; refine.mjs apply engine + audit sidecar), budget removed from prompts → post-compress diagnostic telemetry, lens demotion removed (D3), 5a duplicate-pair inline cap, new ADR. |
| 004 | Deterministic oracle credit | In `benchmarks/qa-plan-v2/lib/goldenOracle.mjs`: exact-normalized `Iterates:` expansion pre-pass (D4), precomputed sibling-repeated branch names as manifest data, recall reported split, score-bundle version bump. Pure functions, TDD. Fixes Loss 3 without rubric tuning. |
| 005 | Acceptance re-run | Regenerate BCIN-8337 end-to-end (input-equivalence protocol of 2026-07-12), re-score, update ACCEPTANCE-RUN doc + spec §6; record first real §8.1 telemetry row. Below-target protocol G6: one adjustment round + one re-run, then ship honestly + file residual. |

## OUT-scope items

None. Every item in the source plan is IN. The plan's own "Out of scope" section (executor-side `Iterates:` expansion, rubric prompt tuning, golden-xmind edits, budget-formula retuning, runRefine header fix) is **implementation scope guidance for the items above**, not backlog items — recorded here so no implementer drifts into them.

## Standing constraints (from source plan + HANDOFF gotchas — bind every item)

- **Benchmark integrity:** capability-matrix article authored ONLY from legacy sources (KB236004/KB8453/KB220151 via tavily, `www2.strategy.com/producthelp`, Developer docs) — never from `goldens/BCIN-8337.xmind`. Golden fixtures (`qa_plan_final.md` hand-edit, xmind, plan-snapshots, calibration JSONs) are never regenerated or edited.
- **`Iterates:` grammar is byte-pinned** across `phase4a.mjs`/`phase4a-contract.md`/`phase4b.mjs` vs `graderPrompts/goldenOracle.md` Rule 3 (ADR 0018). Per-axis dimension IDs (G3) exist so the grammar is never edited. Spine values must not contain `;` (article uses `|`).
- Preservation validators (`qaPlanValidators.mjs` ~1633) are additive-only by design — every 4c merge needs an audit-sidecar row; do not weaken.
- New phase agents (qa-compress) must write a non-empty manifest `output_file`; task prompts must forbid sub-spawning; attempts cap `FQPO_PHASE_MAX_ATTEMPTS=5`.
- Sequencing: Item 002 must land before Item 003 (validators need teeth); Item 004 parallelizable with 003 in principle but runs sequentially (autodev cross-item parallelism out of scope).
- Tests run from **repo root** (`npm test`); golden-oracle tests break from a subdir. TDD mandatory; tests in dedicated `test(s)/` folders.
- NUL-byte guard on authored files: `tr -cd '\000' < file | wc -c` must be 0.
- Working tree has uncommitted operator edits to `drafts/inbox.md` and `skills/qa-plan-orchestrator/docs/qa-plan-orchestrator-workflow.html` — never commit or revert them.
