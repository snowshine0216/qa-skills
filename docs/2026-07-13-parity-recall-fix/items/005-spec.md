# Item 005 — Acceptance re-run (the run's proof)

Run: `parity-recall-fix` · Source plan: `docs/superpowers/specs/2026-07-13-parity-capability-matrix-recall-fix-plan.md` (Item 5)
Depends on: Items 001–004 (all MERGED on `autodev/parity-recall-fix-feature`). Item 001 gives the spine its
capability-matrix lane + per-axis dimension ids (G3); Item 002 gives `validateSpineShape` teeth
(`taxonomy_dispositions[]` + `source_accounting`); Item 003 inverts phase 4 behind `FQPO_EXHAUSTIVE_DRAFT=1`
(exhaustive 4a → new 4c compress → budget-as-diagnostic); Item 004 makes the golden-oracle scorer credit
`Iterates:` declarations deterministically (`bundle_version: 2`, split recall). This item **runs the whole thing
end-to-end, scores it, and records the honest result** — it is not a code change (except the narrow G6 adjustment
lever, and only if the run misses target). All G1–G6 / D1–D6 / Q1–Q4 source-plan decisions are FIXED (operator,
2026-07-13); this spec pins item-level "done" within them and resolves the item's operational residuals.

## Goal

Prove the plan closed the golden-oracle spine-dimension recall gap (2026-07-12: 8/96 = 8.3%, **UNTRUSTED**). Regenerate
BCIN-8337 end-to-end through the post-fix pipeline (flag ON) under the **same input-equivalence protocol** the
2026-07-12 acceptance run used, re-score with the item-004 deterministic-credit scorer + real judge, and record the
result honestly against the Q1 targets: **combined recall ≥ 0.70, duplicate rate < 5%, post-compress size ≤ 60,667 B**.
Capture the first real §8.1 telemetry row. If any target misses, run the G6 protocol (one adjustment round + one
re-run), then ship the honest number and file the residual. The deliverable is an evidence-backed acceptance record —
**not** a guaranteed green ≥70%.

### What is input-equivalent, and what deliberately differs

Held identical to the 2026-07-12 run (the equivalence contract):
- Same Confluence design doc (page 6441893983); same Jira ticket BCIN-8337 + children.
- Figma held PROVISIONAL via `--allow-provisional-ux` when Phase 0.5 CDP is unreachable (headless/autonomous run) →
  the plan carries the PROVISIONAL banner, exactly as 2026-07-12.
- `STRATEGY_KNOWLEDGE_AUTO_PROMOTE=false` — the run must not mutate the reviewed wiki (the spurious
  BCIN-8337→BCIN-8729 fuse was declined last time; keep that guard).
- Pre-fix baseline preserved and untouched at `output/qa-plan-orchestrator/BCIN-8337-prefix-baseline-20260712/`.

Deliberately different (the whole point — this is **input**-equivalence, never code-equivalence):
- `FQPO_EXHAUSTIVE_DRAFT=1` (ON). The regen exercises exhaustive per-value 4a → phase-4c compress → post-compress
  budget diagnostic (Item 003), the enriched capability-matrix spine (Items 001–002), and the deterministic oracle
  credit + `bundle_version: 2` split recall (Item 004).

## Protocol (repeat of 2026-07-12, flag ON)

1. **Regenerate** on a fresh worktree branch `claude/parity-recall-fix-005` cut from the feature branch:
   `FQPO_EXHAUSTIVE_DRAFT=1 STRATEGY_KNOWLEDGE_AUTO_PROMOTE=false bash skills/qa-plan-orchestrator/scripts/run.sh BCIN-8337`
   (add `--allow-provisional-ux` and `--resume` after the Phase 0.5 halt when CDP is unreachable). `SPAWN_BRIDGE=orchestrator`:
   the orchestrator drives phases and spawns manifest agents (spine-resolver, qa-compress, drafting, review, XF-audit,
   judge) natively; the operator/loop only re-emits `--resume` on each `SPAWN_MANIFEST` per the resume handshake. Attempts
   cap `FQPO_PHASE_MAX_ATTEMPTS=5` per phase.
2. **Seed the eval.** Score the regenerated `qa_plan_final.md` against `goldens/BCIN-8337.xmind` via the
   `benchmarks/qa-plan-v2` run-eval path (run from the **repo root**), producing
   `output/qa-plan-orchestrator/BCIN-8337/eval/golden_oracle_BCIN-8337.json` (`bundle_version: 2`). The two deterministic
   pre-passes (declaration-expansion + header-evidence, Item 004) run first and are trusted by construction; the judge
   receives the **residual only**.
3. **Run the judge in manifest mode.** `LLM_GRADER_BRIDGE` unset ⇒ the scorer emits the recall + calibration judge
   manifest; a **general-purpose judge subagent** (`judge_model_id: claude-opus-4-8`, `rubric_version: v3`) scores it and
   the verdict is fed back via the output-file resume handshake. The subagent NEVER spawns further agents.
4. **Record** the numbers in the committable acceptance doc + spec §6 + TODOS (see Acceptance criteria 8–9), and the
   working record + score bundle under the gitignored `output/` tree.
5. **G6 gate.** ~~If combined recall < 0.70, or dup ≥ 5%, or size > 60,667 B: run exactly ONE adjustment round (scope in
   criterion 10) + one re-run of steps 1–4, then ship the honest number and file the residual.~~ **[refined — RD-1.]**
   If **combined recall < 0.70**: run exactly ONE adjustment round (scope in criterion 10) + one re-run of steps 1–4,
   then ship the honest number and file the residual. If the **only** miss is **dup ≥ 5%** or **size > 60,667 B**: none
   of the three named G6 levers can move it (dedup is phase-4c's job; size is the post-compress budget diagnostic —
   both explicit Non-goals to retune), so the adjustment round would be **vacuous** — skip it and go straight to
   shipping the honest number + filing the residual. The re-run is spent only when there is a recall lever to pull.

## Acceptance criteria

1. **Fresh regen, flag ON, input-equivalent.** `qa_plan_final.md` is regenerated end-to-end under
   `SPAWN_BRIDGE=orchestrator` with `FQPO_EXHAUSTIVE_DRAFT=1`, the 2026-07-12 inputs (page 6441893983, BCIN-8337 +
   children, `--allow-provisional-ux` when CDP unreachable, `STRATEGY_KNOWLEDGE_AUTO_PROMOTE=false`). The pre-fix
   baseline directory is untouched. The regenerated plan carries the exhaustive→compressed `Applies to:`/`Iterates:`
   grammar and, when Figma stays unreachable, the PROVISIONAL banner. **Precondition + verification (RD-2):** the regen
   runs into a **fresh run dir with no pre-existing `task.json`** — `run.sh` stamps `task.drafting_mode = "exhaustive"`
   once at phase-4a start and only runs phase 4c when that stamp is present; on an unstamped/stale `task.json` it
   **silently downgrades to legacy and skips phase 4c** (`run.sh:225-226`), which would nullify the exhaustive→compress
   premise while still emitting a plausible-looking plan. Criterion 1 is therefore satisfied only when
   `task.json.drafting_mode == "exhaustive"` AND a `qa_plan_phase4c_r<n>.md` artifact exists — assert both, do not infer
   exhaustive mode from the env var alone.
2. **Combined recall ≥ 0.70 — reported split, recorded honestly.** The fresh
   `eval/golden_oracle_BCIN-8337.json` (`bundle_version: 2`) carries
   `recall.{total_golden_leaves, deterministic_covered, judge_covered, residual_count, deterministic, judge, combined}`.
   The **`combined`** figure is the acceptance number; `recall.deterministic` is trusted by construction and
   `recall.judge` carries its calibration `untrusted` flag. Target: `combined ≥ 0.70`. Per G6, **a below-target
   `combined` recorded honestly (split lanes shown, judge trust stated) with a residual filed also satisfies this
   criterion** — the item's "done" is an honest evidence-backed number, not a forced green.
3. **Duplicate rate < 5%** on the fresh regen (post-4c compress), measured by the same `duplicateGate.mjs`/judge path as
   2026-07-12 (baseline ~25%).
4. **Post-compress size ≤ 60,667 B** (the pre-fix baseline byte size; Q1 ceiling).
5. **First real §8.1 telemetry row present.** `task.json.priority_budget_diagnostic =
   { candidate_count, compressed_count, band, budget, formula, computed_at }` is populated by the live regen (written by
   `runPhase.mjs`, mirrored to run telemetry `run.priority_budget_diagnostic`); `candidate_count`, `compressed_count`,
   and `band` reflect the exhaustive→compressed counts of this run.
6. **Judge dispatched correctly.** Manifest mode (`LLM_GRADER_BRIDGE` unset), `judge_model_id: claude-opus-4-8`,
   `rubric_version: v3`, residual-only judging (Item 004); verdict returned through the resume handshake; no
   sub-spawning by the judge subagent.
7. **Refine-leg 0-new-dups re-check — honest.** If an authenticated Figma capture is available at run time, drop it into
   the run dir's `context/` and run `bash skills/qa-plan-orchestrator/scripts/run.sh --refine BCIN-8337`, then assert
   `REFINE_DUPLICATE_CANDIDATES` adds zero novel pairs and the `figma-pending` marker clears. If Figma is still
   unreachable, the leg is recorded **blocked-again**, carrying the 2026-07-12 operator-authenticated PASS as the
   standing evidence. The leg is **never fabricated**; blocked is a valid recorded outcome.
8. **Committable acceptance record written and tracked.** `docs/2026-07-13-parity-recall-fix/ACCEPTANCE-RUN-2026-07-13.md`
   (git-tracked) carries: the criteria table (recall/dup/size verdicts), the split-recall numbers transcribed from the
   bundle, the §8.1 telemetry row, the refine-leg status, and the G6 disposition. The working record
   (`output/qa-plan-orchestrator/BCIN-8337/eval/ACCEPTANCE-RUN-2026-07-13.md`) and the score bundle
   (`eval/golden_oracle_BCIN-8337.json`) are run artifacts under the **gitignored** `output/` tree — not committed; their
   numbers live in git only through the committable copy + spec §6.
9. **Spec §6 + TODOS updated.** `docs/2026-07-11-qa-plan-structural-coverage/items/001-implementation-summary.md` §6's
   recall bullet is updated to this run's trusted combined number (replacing the "8/96 = 8.3% UNTRUSTED / methodology
   gap" text with the post-fix result and its split/trust framing); the two `TODOS.md` structural-coverage follow-up
   entries — "Recall methodology gap" and "`--refine`-with-late-Figma → zero new duplicates" — are resolved or updated to
   this run's outcome (the methodology gap is what this whole run structurally closes).
10. **G6 protocol honored.** On ~~any missed target~~ **a missed _recall_ target (RD-1)**, exactly ONE adjustment round touching **only** naming alignment
    (capability-matrix article / spine dimension-value spellings so declared values normalize-match golden leaf values),
    per-axis dimension ids (G3 `-rows`/`-columns`), or matcher normalization (`goldenOracle.mjs` normalize / axis-suffix)
    — then one re-run. If still below target: ship the improvements, record the honest number, file the residual as a
    named follow-up. The golden xmind, calibration JSONs, rubric prompt text (Rules 1/2/3), and the budget formula are
    **never** touched. **A dup-only or size-only miss has no in-scope lever here (RD-1):** the three levers all move
    exact-match _recall_ credit; they do not merge duplicates (phase-4c) or shrink bytes (compress/budget diagnostic),
    both of which are Non-goals to retune — so such a miss is filed as a residual without a (vacuous) adjustment re-run.
    Matcher-normalization edits are safe to make in isolation: `normalize()` feeds only the deterministic-credit matcher,
    never `judgeAgreement` (which compares exact leaf strings), so a G6 normalize change cannot rebase the calibration
    trust gate (verified `goldenOracle.mjs:74` vs `:445`).
11. **Hygiene.** Every authored/edited doc is NUL-clean (`tr -cd '\000' < <file> | wc -c` == 0) before commit; commit is
    by explicit path (this item's docs only); the working-tree operator edits to `drafts/inbox.md` and the workflow HTML
    are never staged; **do not push**.

## Non-goals

- **No golden / calibration edits.** `goldens/BCIN-8337.xmind`, `BCIN-8337.calibration.json`, plan-snapshots, and the
  rubric-rule3 calibration are read-only fixtures used to score, never regenerated or edited (benchmark integrity).
- **No rubric-prompt tuning.** Rules 1/2/3 of `goldenOracle.md` stay byte-identical; `rubric_version` stays `v3`. The
  2026-07-12 Rule-2 text tuning was a measured negative result and is not reopened.
- **No budget-formula retune.** The formula is diagnostic-only (Item 003); this run *collects* the first §8.1 data point,
  it does not retune the formula.
- **No default flag flip.** Q4 flips `FQPO_EXHAUSTIVE_DRAFT` to default-ON **after** one clean acceptance run; the flip is
  a **follow-up item**, not part of 005 (see resolved residual R5). 005 records whether the "one clean run" precondition
  is met and files the flip; it does not change the default.
- **No new pipeline / scorer code.** Items 001–004 are complete. The only code 005 may touch is the narrow G6 alignment
  lever in criterion 10, and only if the run misses target.
- **No fabricated evidence.** A blocked leg (refine/Figma) is recorded as blocked; an untrusted judge lane is recorded as
  untrusted. No leg is run with invented data.
- **No rewrite of 2026-07-12 history.** The 2026-07-12 acceptance doc stays as the prior record; 005 writes a new dated
  doc rather than overwriting it.

## Constraints

- **Input-equivalence, not code-equivalence.** Inputs are held identical to 2026-07-12; the pipeline is deliberately the
  post-fix one (flag ON + Items 001–004). Divergence in the *result* is the signal being measured, not a protocol
  violation.
- **Benchmark integrity.** The capability-matrix knowledge lane was authored only from legacy sources (shipped Item 001);
  the golden is used solely to verify afterward. No authored content is ever lifted from the golden.
- **Orchestrator-driven spawning.** `SPAWN_BRIDGE=orchestrator`; the orchestrator drives phases and spawns manifest
  agents natively. **Subagents never spawn agents** (spine-resolver, qa-compress, drafting, review, XF-audit, and the
  judge each run leaf-only). `FQPO_PHASE_MAX_ATTEMPTS=5`; resume/re-emit handshake per SKILL.md.
- **Repo-root execution.** The regen and the golden-oracle scoring run from `/Users/xuyin/Documents/Repository/qa-skills`;
  the golden-oracle suite resolves `goldens/` and the rubric via `import.meta.url` and breaks from a subdirectory.
- **Commit discipline.** NUL-guard before commit; commit by explicit path; never touch the working-tree operator edits;
  do not push.

## Open questions — resolved during brainstorming

- **R1 — Committable-artifact placement (the crux).** RESOLVED. `output/` is gitignored (`output/*`, `**/output`); the
  2026-07-12 `ACCEPTANCE-RUN-2026-07-12.md` and `eval/golden_oracle_BCIN-8337.json` are **not** in git (verified:
  `git log` on the doc is empty; the only tracked paths under `output/**` are `output/.gitkeep` and one BCDA-9155 file).
  Those 2026-07-12 numbers reached git only through the tracked `001-implementation-summary.md` §6 and `TODOS.md`.
  **Decision:** (a) the fresh working record `output/qa-plan-orchestrator/BCIN-8337/eval/ACCEPTANCE-RUN-2026-07-13.md`
  and the score bundle stay under the gitignored `output/` tree (run artifacts, not committed; 2026-07-12 doc kept as
  history); (b) the **committable** copy is `docs/2026-07-13-parity-recall-fix/ACCEPTANCE-RUN-2026-07-13.md` (tracked,
  git-of-record for the run's proof); (c) the tracked numbers-of-record — `001-implementation-summary.md` §6 and the
  `TODOS.md` follow-ups — are updated in place.
- **R2 — Judge model + dispatch.** RESOLVED. Manifest mode (`LLM_GRADER_BRIDGE` unset) → general-purpose judge subagent,
  `judge_model_id: claude-opus-4-8`, `rubric_version: v3`, residual-only (Item 004), `bundle_version: 2`; verdict fed
  back via the resume handshake; the judge subagent does not sub-spawn.
- **R3 — Refine-leg 0-new-dups re-check honesty.** RESOLVED. The 2026-07-12 refine leg already PASSED (0 new dups) via an
  operator-authenticated `claude-in-chrome` capture. In the autonomous 005 regen, Figma CDP is expected unreachable, so
  the leg is honest-conditional: run `--refine` + assert 0-new-dups **iff** an authenticated capture is available;
  otherwise record **blocked-again** and carry the 2026-07-12 authenticated PASS. Never fabricated.
- **R4 — Telemetry row location.** RESOLVED. `task.json.priority_budget_diagnostic =
  { candidate_count, compressed_count, band, budget, formula, computed_at }`, written by `runPhase.mjs` and mirrored to
  `run.priority_budget_diagnostic`. This is the first real §8.1 row; acceptance requires it populated from the live regen.
- **R5 — Q4 flag-flip scope.** RESOLVED (recommendation recorded, not executed). The default flip of
  `FQPO_EXHAUSTIVE_DRAFT` is a **follow-up item**, not part of 005 — **unless** the acceptance run is clean AND the flip
  is a one-line default change with its own snapshot/flag test. Rationale: flipping the default is a skill behavior change
  that needs its own test + PR + review; folding it into the proof item muddies scope and risks shipping a default change
  on a path not independently gated. 005 records whether Q4's "one clean acceptance run" precondition is met and files the
  flip as a named follow-up.
- **R6 — G6 "one adjustment round" scope.** RESOLVED. May touch only naming alignment / per-axis dimension ids /
  matcher normalization (criterion 10). May NOT touch the golden, calibration, rubric prompts, or the budget formula.
  Then one re-run; if still below target, ship + file residual — which satisfies the acceptance criterion (criterion 2).
- **R7 — What "seeded the fresh eval regen" means.** RESOLVED. Regenerate `qa_plan_final.md` via `run.sh BCIN-8337`
  (flag ON), then score that plan with the `benchmarks/qa-plan-v2` run-eval path from the repo root; the deterministic
  pre-passes credit first (trusted), the judge scores the residual in manifest mode, and the whole `bundle_version: 2`
  object is serialized to `eval/golden_oracle_BCIN-8337.json`. The pre-fix baseline is never re-derived.

## Resolved decisions (grill 005 — autonomous, recommended answers auto-accepted 2026-07-13)

- **RD-1 — G6 trigger vs lever scope (internal inconsistency, fixed).** The G6 gate (step 5) originally triggered "one
  adjustment round" on **any** of {recall < 0.70, dup ≥ 5%, size > 60,667 B}, but all three named levers (naming
  alignment / per-axis dimension ids / matcher normalization, criterion 10) move only **exact-match recall credit**.
  Deduplication is phase-4c's job and plan size is the post-compress budget diagnostic — both explicit Non-goals to
  retune — so a **dup-only or size-only** miss has **no in-scope G6 lever**, and the adjustment round + re-run would be
  vacuous. RESOLVED: the adjustment round exists only for a **recall** miss; a dup-only/size-only miss skips straight to
  ship-honest + file-residual. Step 5 and criterion 10 refined in place. (This does not weaken acceptance: criterion 2
  already makes an honestly-recorded below-target combined + filed residual a PASS.)
- **RD-2 — `drafting_mode` fresh-dir precondition (silent-legacy trap, guarded).** `run.sh` stamps
  `task.drafting_mode = "exhaustive"` once at phase-4a start and gates phase 4c on that stamp; on an unstamped/stale
  `task.json` it **silently downgrades to legacy and skips phase 4c** (`run.sh:225-226`), emitting a plausible plan that
  never exercised the exhaustive→compress pipeline this whole run exists to prove. A fresh worktree with an empty
  `output/` avoids the trap (phase 4a stamps before the phase-4c gate is evaluated; the `--resume` after the phase-0.5
  halt is upstream of phase 4a, so it is safe). RESOLVED: criterion 1 now carries the precondition (fresh run dir, no
  pre-existing `task.json`) and a positive verification (`task.json.drafting_mode == "exhaustive"` **and** a
  `qa_plan_phase4c_r<n>.md` artifact present) — the exhaustive mode is asserted from the stamp/artifact, never inferred
  from the env var alone.
- **RD-3 — `;`-sanitize follow-up is CLOSED, not open (residual framing).** The 2026-07-12 refine leg's
  `REFINE_SPINE_STALE` was caused by an unescapable `;` in a re-resolved spine value; that named follow-up is now
  **shipped** — `sanitizeSpineValue` (`spineResolverInputs.mjs:28`) plus the resolver-agent "Sanitize `;` out of every
  emitted spine value" contract (`qa-spine-resolver.agent.md:61-65`). RESOLVED: the criterion-8 acceptance doc and any
  residual list must record this follow-up as **CLOSED** and must **not** re-file it; if the criterion-7 refine leg runs
  with a real capture, the spine re-resolve is expected to complete cleanly (no `;`-driven `REFINE_SPINE_STALE`), which
  is strictly better than the 2026-07-12 evidence — but the leg stays honest-conditional and PASS is still carried from
  the 2026-07-12 authenticated capture when Figma is unreachable.
- **RD-4 — "same input-equivalence protocol" is INPUT-equivalence only; the scorer deliberately differs (confirmed,
  no change).** The Goal's phrase "same input-equivalence protocol the 2026-07-12 run used" is scoped by the
  "What is input-equivalent, and what deliberately differs" section: the 2026-07-12 run scored with **rubric v2 / scalar
  recall / judge-over-all-96-leaves**; 005 scores with **rubric v3 / `bundle_version: 2` / deterministic pre-pass +
  residual-only judge** (Items 004). The judge **dispatch mechanism** is identical (manifest mode, `LLM_GRADER_BRIDGE`
  unset, general-purpose subagent, `claude-opus-4-8`, output-file resume handshake); only the payload the judge sees
  (residual, not all 96) and the rubric version differ, by design. No change — criterion 6 already pins v3 and the
  divergence is the measured signal, not a protocol violation.
- **RD-5 — Routing halt will not fire; parity-map is populated (confirmed).** `HALT_ROUTING_UNCONFIRMED` (exit 5) fires
  only on tier-T3/`type_unconfirmed` routing with parity signals; `references/parity-map.json` now carries a BCIN-8337
  entry (`feature_type: parity-port`, real `legacy_reference`, `capability_matrix: capability-matrix-advanced-sort`), so
  routing resolves at tier T1 and suppresses the halt. Only `HALT_UX_PREFLIGHT` (exit 3, cleared by
  `--allow-provisional-ux`) is expected in the autonomous run. No change.
- **RD-6 — Telemetry field path matches code (confirmed).** Criterion 5's `task.json.priority_budget_diagnostic` +
  `run.priority_budget_diagnostic` mirror are written by `runPhase.mjs:1610-1611`; field set
  `{ candidate_count, compressed_count, band, budget, formula, computed_at }` matches ADR 0021 §3. No change.

**ADR bar (three-of-three, applied honestly): NOT MET → no ADR.** This is a run-protocol/acceptance item. RD-1 and RD-2
are spec-internal tightenings of the already-documented G6 protocol (source plan G6 + criterion 10) and of run.sh's
already-shipped `drafting_mode` stamp (ADR 0021) — neither is a new hard-to-reverse architectural decision with a
genuine unpicked alternative. **CONTEXT.md: no new term** — the item reuses existing vocabulary (Golden oracle, Split
recall, Deterministic oracle credit, Feature-type routing, Provisional plan); "G6 protocol" and "acceptance run" are
procedural, not glossary-worthy.
