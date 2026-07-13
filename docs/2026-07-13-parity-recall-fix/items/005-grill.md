Verdict: PASS

Subagent: opus
Questions resolved: 6 (RD-1…RD-6)
Spec refined in place: docs/2026-07-13-parity-recall-fix/items/005-spec.md — 3 strike-throughs (step-5 G6 gate,
criterion-10 trigger scope, criterion-1 fresh-dir precondition) + `## Resolved decisions` (RD-1…RD-6) appended. No
unresolvable contradiction with any load-bearing ADR (0019/0020/0021/0022) or feature-branch code; FAIL was not
warranted. Every gap is resolvable additively; the item HONORS (does not contradict) the FIXED G1–G6 / D1–D6 / Q1–Q4
source-plan decisions and the ADR-0022 deterministic-credit / bundle_version invariants.

# Protocol-mismatch catches (spec claim vs reality)

Two substantive, one confirming-null, three confirmations.

1. **RD-1 (headline — internal inconsistency).** The G6 gate triggered "one adjustment round" on ANY of
   {recall < 0.70, dup ≥ 5%, size > 60,667 B}, but all three named levers — naming alignment, per-axis dimension ids,
   matcher normalization (criterion 10) — move only exact-match RECALL credit. Dedup is phase-4c's job and size is the
   post-compress budget diagnostic, both explicit Non-goals to retune. So a dup-only or size-only miss has NO in-scope
   lever and the round is vacuous. Refined: adjustment round exists only for a recall miss; dup/size-only miss →
   straight to ship-honest + file-residual. Verified the levers cannot move dup/size: dup rate is `duplicateGate.mjs` +
   judge over the post-compress plan, not touched by spine value spellings; `normalize()` (goldenOracle.mjs:74) feeds
   only deterministic-credit matching, never `judgeAgreement` (:445, exact-leaf compare) — so a G6 normalize change also
   cannot rebase the calibration trust gate.

2. **RD-2 (operational trap, guarded).** `run.sh` gates phase 4c on the `task.drafting_mode == "exhaustive"` stamp
   (set once at phase-4a start); on an unstamped/stale `task.json` it silently downgrades to LEGACY and skips phase 4c
   (`run.sh:225-226`) while still emitting a plausible plan — nullifying the exhaustive→compress premise the whole run
   proves. A fresh worktree with empty `output/` avoids it (phase 4a stamps before the phase-4c gate; the post-0.5
   `--resume` is upstream of 4a). Criterion 1 now carries the fresh-dir precondition + a positive check
   (`drafting_mode == "exhaustive"` AND a `qa_plan_phase4c_r<n>.md` artifact present), so exhaustive mode is asserted,
   never inferred from the env var.

3. **RD-3 (stale residual framing).** The 2026-07-12 refine leg's `REFINE_SPINE_STALE` `;`-sanitize follow-up is
   CLOSED — Item 001 shipped `sanitizeSpineValue` (`spineResolverInputs.mjs:28`) + the resolver-agent sanitize contract
   (`qa-spine-resolver.agent.md:61-65`). The MEMORY note ("spine-resolver `;` sanitize still open") is stale. The
   criterion-8 acceptance doc must record it CLOSED and not re-file it.

# Confirmations (spec claim holds against live code)

- **RD-4** — "same input-equivalence protocol" is INPUT-equivalence only; the scorer deliberately differs (2026-07-12
  rubric v2 / scalar recall / all-96-leaf judge → 005 rubric v3 / `bundle_version: 2` / deterministic pre-pass +
  residual-only judge). Judge dispatch mechanism identical (manifest mode, `LLM_GRADER_BRIDGE` unset, general-purpose
  subagent, `claude-opus-4-8`, output-file resume handshake); only payload + rubric version differ by design.
  Criterion 6 already pins v3. No change.
- **RD-5** — `HALT_ROUTING_UNCONFIRMED` (exit 5) will NOT fire: `parity-map.json` carries a populated BCIN-8337 entry
  (parity-port + real `legacy_reference` + `capability_matrix`), so routing resolves at tier T1. Only `HALT_UX_PREFLIGHT`
  (exit 3, cleared by `--allow-provisional-ux`) is expected. No change.
- **RD-6** — `task.json.priority_budget_diagnostic` + `run.priority_budget_diagnostic` mirror written by
  `runPhase.mjs:1610-1611`; field set matches ADR 0021 §3. No change.

# G6 lever adjustability (all three confirmed isolated)

- **Naming alignment** — edits `knowledge/domain/capability-matrix-advanced-sort.md` values / resolver spellings
  (knowledge, not golden). Adjustable.
- **Per-axis dimension ids** (`-rows`/`-columns`) — driven by the article `axes:` field + `decomposeDimensionId`
  (goldenOracle.mjs:97) / `AXIS_SUFFIXES` (:92); zero `Iterates:` grammar change (G3). Adjustable.
- **Matcher normalization** — `normalize()` (:74) is pure scorer code feeding only the deterministic-credit lane;
  `judgeAgreement` (:445) matches exact leaf strings, so it does not touch the golden xmind, calibration JSONs, rubric
  prompt, or budget formula. Adjustable.

# Docs synced

- Spec 005 refined in place (3 strikes + RD-1…RD-6 Resolved decisions).
- CONTEXT.md — no new glossary term (item reuses existing vocabulary; procedural terms are not glossary-worthy).
- ADR — none (three-of-three bar honestly NOT met for a run-protocol item; RD-1/RD-2 tighten already-documented
  decisions ADR 0021 + source-plan G6, not new hard-to-reverse trade-offs).
