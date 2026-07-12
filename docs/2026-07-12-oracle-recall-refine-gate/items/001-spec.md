# Item 001 — Refine UX-evidence gate

- **Run:** `oracle-recall-refine-gate` (`docs/2026-07-12-oracle-recall-refine-gate/`)
- **Origin design:** `docs/superpowers/specs/2026-07-12-golden-oracle-recall-credit-and-refine-ux-gate-design.md`
  §2 (G3/G4), §5, §6, §7, §10 — those §10 rows are SETTLED intent; this spec pins
  item-level "done" against the code, it does not reopen them.
- **Master:** `docs/2026-07-12-oracle-recall-refine-gate/MASTER-SPEC.md` § "001 — Refine UX-evidence gate"
- **Primary code under change:** `skills/qa-plan-orchestrator/scripts/lib/refine.mjs`
  (`runRefine`, `clearMatchingProvisional` @ 81, unconditional clear @ 692-697),
  `skills/qa-plan-orchestrator/scripts/run.sh` (the `--refine` arm @ 45-61),
  and — shared — `skills/qa-plan-orchestrator/scripts/lib/runPhase0_5.mjs`
  (extract its halt renderer) + `skills/qa-plan-orchestrator/scripts/lib/promptBuilders.mjs`
  (pin the deferred-evidence sentinel the recognizer keys on, @ 302-307).

## Goal

`--refine` must apply the main workflow's UX-evidence practice so it can no longer silently
strip the `figma-pending` PROVISIONAL marker while Figma is still behind the auth wall. Today
`runRefine` runs no reachability/arrival check and clears `figma-pending` unconditionally after
any successful refine (`refine.mjs:692-697`), so refining with only an operator supplement —
while the design is still unreachable — silently drops the PROVISIONAL banner
(`finalPlanHeader.mjs:37-53`) and re-renders `UX / Figma:` as if evidence existed. This item
inserts a new gate (step 0.5) into `runRefine`, placed after the parse-lint gate (exit 4) and
before the evidence-hash no-op gate: a pure, browser-free capture-arrival recognizer satisfies
the gate when real Figma evidence has landed; otherwise the gate reuses the exact phase-0.5
practice (`captureFigmaProbe` + `decidePreflight` + `FQPO_ALLOW_PROVISIONAL_UX`) — `pass`
re-dispatches the phase-1 Figma leg, `halt` prints `HALT_UX_PREFLIGHT` and exits 3 with nothing
modified and the marker retained, `provisional` (flag) proceeds with the marker retained and the
banner persisting. The marker is cleared by a pure predicate `shouldClearFigmaPending`, and only
when the gate observed capture arrival. The `--refine` arm of `run.sh` gains
`--allow-provisional-ux` parity with the pipeline arm. Every mechanism is keyed to markers /
schemas (the `figma-pending` marker kind, the `/figma/i` basename family, the `figma_metadata_<KEY>.md`
name, the deferred-evidence sentinel) with the feature key as a parameter — zero BCIN-8337
hard-coding.

## Acceptance criteria

Each item below is independently verifiable by a named test or an observable command/exit code.

### Gate placement and skip

1. **AC-1 — gate order.** In `runRefine`, the UX-evidence gate runs strictly after the
   parse-lint gate (`parseLintBaseline` → exit 4) and strictly before the evidence-hash no-op
   gate (`isRefineNoop` → `REFINE_NOOP` exit 0). Verifiable: a subprocess whose baseline breaks
   the 4-space grammar still exits 4 with `HALT_REFINE_PARSE` (parse-lint wins); a marker+unreachable
   case halts (exit 3) even when the evidence set is otherwise a no-op (gate precedes no-op).
2. **AC-2 — skip on no marker.** When `task.provisional` carries no `figma-pending` marker the
   gate is a no-op: no probe is attempted, no state is changed by the gate, and refine proceeds
   exactly as the pre-change behavior (parity with phase 0.5's skip when `seed_figma_url` is
   absent). Verifiable by smoke case (d) below.

### Capture-arrival recognizer (pure, deterministic, no browser)

3. **AC-3 — recognizer signature.** A pure function decides arrival from the manifest diff
   (current `context/` file hashes vs `refine_evidence_manifest.json`) plus, for the metadata
   file only, a marker-presence read. It performs no I/O; the I/O edge supplies the file list,
   hashes, and metadata-file marker flag.
4. **AC-4 — recognizer truth table** (unit test over synthetic manifest-diff fixtures). Arrival
   is TRUE iff some new-or-changed `context/` file's basename matches `/figma/i`, EXCLUDING
   `figma_metadata_<featureId>.md` while its content still contains the deferred-evidence
   sentinel. Concretely, each row is asserted:
   - new `figma_capture_late_<KEY>.md` (basename matches `/figma/i`, not the metadata file) → arrival
   - `figma_metadata_<KEY>.md` changed AND sentinel removed → arrival
   - `figma_metadata_<KEY>.md` changed but sentinel STILL present → NOT arrival
   - `figma_metadata_<KEY>.md` newly created carrying the sentinel → NOT arrival
   - a changed/new non-`/figma/i` `context/` file → NOT arrival
   - no context change at all → NOT arrival

### No-arrival → main-workflow practice (reuses the phase-0.5 pure pieces)

5. **AC-5 — pass re-dispatches, never silent-degrades.** On no arrival, the gate calls
   `captureFigmaProbe(task.seed_figma_url, runDir)` then
   `decidePreflight({figmaUrl, probe, allowProvisional: FQPO_ALLOW_PROVISIONAL_UX === 'true'})`.
   A `pass` (authenticated CDP session) re-dispatches the phase-1 Figma evidence leg (reusing
   `runSingleAgent` + the non-provisional Figma prompt branch, output `figma_metadata_<KEY>.md`
   with the sentinel removed); arrival becomes true and refine proceeds. A re-dispatch/capture
   FAILURE after a passing probe is treated as `halt` with the capture-failure reason — never a
   silent proceed (parity with the `noSilentFigmaDegrade` invariant). Verifiable: a unit/smoke
   asserting the pass path emits the phase-1 Figma `SPAWN_MANIFEST` (dispatch) and that a
   simulated capture failure yields exit 3, not a cleared marker.
6. **AC-6 — halt.** A `halt` decision prints the `HALT_UX_PREFLIGHT` block (same renderer and
   remediation text as `runPhase0_5.mjs`, login-wall-vs-capture-failure reason preserved) with
   an added line naming the expected `context/` capture pattern so a misnamed capture is
   self-diagnosable, exits 3, modifies nothing on disk, and retains the marker.
7. **AC-7 — provisional (flag).** A `provisional` decision (flag passed, probe unreachable)
   proceeds with the other evidence, retains the `figma-pending` marker, and leaves the
   PROVISIONAL banner intact. The evidence-hash no-op gate still runs after: a flag-escaped
   refine with no changed evidence yields `REFINE_NOOP` exit 0, marker retained.

### Conditional clear

8. **AC-8 — `shouldClearFigmaPending` truth table** (unit). Pure predicate
   `shouldClearFigmaPending({markerPresent, captureArrived})` returns TRUE only when BOTH are
   true; the other three rows return FALSE. The commit-phase clear at `refine.mjs:696` calls it
   with `captureArrived` set only by observed arrival (recognizer) or a successful pass-path
   capture; the stale comment block (`refine.mjs:692-695`) is replaced with the arrival contract.
9. **AC-9 — marker survives the non-arrival commit path.** When the gate proceeds under the
   provisional flag (no arrival, no capture), a successful refine that reaches commit leaves
   `task.provisional` still containing `figma-pending` (predicate returns FALSE), so
   `buildFinalPlanHeader` still emits the PROVISIONAL banner.

### CLI wiring

10. **AC-10 — refine arm accepts the flag.** `run.sh`'s `--refine` arm accepts
    `--allow-provisional-ux` in any position relative to the issue key and exports
    `FQPO_ALLOW_PROVISIONAL_UX=true` exactly as the pipeline arm (`run.sh:93`); the issue key is
    still resolved correctly when the flag is present. Usage text documents
    `--refine <ISSUE_KEY> [--allow-provisional-ux]`. Verifiable by a bash test asserting the env
    export and correct key parse for both arg orders.

### Marker sentinel (recognizer determinism)

11. **AC-11 — one shared sentinel constant.** A single deferred-evidence sentinel constant (e.g.
    `DEFERRED EVIDENCE`, matched case-insensitively) is the sole source of truth: the phase-1
    provisional Figma writer prompt (`promptBuilders.mjs`, the `isFigmaProvisional` branch @
    302-307) mandates emitting that exact token verbatim into `figma_metadata_<KEY>.md`, and the
    recognizer's exclusion clause keys on the same constant. Verifiable: a test asserts the
    provisional prompt contains the sentinel token and the recognizer imports/keys the identical
    constant (no second literal).

### Halt renderer reuse

12. **AC-12 — single halt renderer.** The `HALT_UX_PREFLIGHT` block renderer (currently the
    private `haltBlock`/`describeHaltReason` in `runPhase0_5.mjs`) is extracted to a shared pure
    function parameterized by phase id (`phase0_5` vs `refine`) and an optional extra-remediation
    line; both call sites use it, producing byte-identical output for the shared lines.
    Verifiable: a unit test on the shared renderer for both phase ids.

### Subprocess-smoke outcomes (origin §7 — the four concrete cases)

13. **AC-13 — smoke (a): hard halt.** marker + no capture arrival + probe unreachable + no flag →
    process exits 3, `HALT_UX_PREFLIGHT` in combined output, `qa_plan_final.md` byte-identical to
    the baseline, `task.json` `figma-pending` marker retained.
14. **AC-14 — smoke (b): provisional proceed.** marker + probe unreachable + `--allow-provisional-ux`
    + a changed non-Figma `context/` evidence file → refine completes (`REFINE_APPLIED`, exit 0),
    `figma-pending` marker retained in `task.json`, and the PROVISIONAL banner still renders (the
    baked banner line is preserved in the committed plan and `buildFinalPlanHeader` for the
    retained-marker task still emits it).
15. **AC-15 — smoke (c): arrival clears.** marker + a recognizer-conformant capture file in
    `context/` (basename matches `/figma/i`, distinct from a still-provisional metadata file) →
    refine completes, `figma-pending` marker cleared (`task.provisional === []`). (The existing
    happy-path add+merge smoke, `refine.runSmoke.test.mjs:95-176`, is reworked/retained as this
    case since its supplement already conforms to the recognizer.)
16. **AC-16 — smoke (d): no marker skips.** no `figma-pending` marker → the gate is skipped and
    the existing refine behavior is byte-identical to the pre-change baseline (same committed plan,
    same exit, no probe attempted).

### Regression

17. **AC-17 — full suite green.** All existing `skills/qa-plan-orchestrator` refine tests
    (`refine.*.test.mjs`, `refine.runSmoke.test.mjs`) plus the new unit + smoke tests pass; the
    phase-0.5 tests still pass after the halt-renderer extraction; exit-code semantics stay
    distinct (3 = UX halt, 4 = parse-lint).

## Non-goals

- **No new `--figma-url` at refine time** — refine consumes the existing `task.seed_figma_url`;
  it never accepts or re-seeds a Figma URL (carried from origin §2 / MASTER-SPEC).
- **No Figma authentication automation** — the pass-path capture still follows the operator
  recipe in `references/ux-evidence-preflight.md` (reuse-first Chrome / CDP attach); this item
  drives that plumbing, it does not automate the login.
- **No qa-browser-test executor changes** — parsing/execution of the resulting plan is untouched;
  execution-side behavior is out of scope.
- Out of this item entirely (owned by 002/003): rubric v3 / calibration pinning, the `Iterates:`
  grammar chain, golden-oracle changes, spine-evidence gathering.

## Constraints

- **Generic, marker/schema-keyed, zero BCIN-8337 hard-coding.** The recognizer keys on the
  `/figma/i` basename family, the `figma_metadata_<featureId>.md` name (featureId is a parameter),
  and the shared deferred-evidence sentinel; the clear keys on the `figma-pending` marker kind.
  No feature key, plan text, or scenario count is ever hard-coded. BCIN-8337 appears only as an
  acceptance fixture, not in code.
- **Exit codes stay distinct:** 3 = UX halt (parity with phase 0.5), 4 = parse-lint (existing).
  The UX gate must never collapse into or shadow the parse-lint exit.
- **Gate order:** after the parse-lint gate, before the evidence-hash no-op gate. Placing the
  gate before the no-op gate is what makes smoke case (a) halt even when the surrounding evidence
  set is otherwise unchanged — a pending marker means the plan still owes evidence, and the
  operator invoked refine to resolve it.
- **Arrival check BEFORE probe.** A capture the operator made in their own already-authenticated
  Chrome (landed as a `context/` file) must satisfy the gate WITHOUT a live CDP session — so the
  deterministic manifest-diff recognizer runs first, and the browser probe is attempted only when
  no arrival is detected.
- **Probe-pass re-dispatch failure is a halt, never a silent proceed** — a probe that passes but a
  capture leg that then fails is rendered as `halt` (capture-failure reason) with exit 3; the
  marker is never cleared on a failed capture (parity with the parent design's no-silent-Figma-degrade
  invariant).
- **Nothing modified on the halt path.** The halt must occur before any disk write (before
  `commitRefinedPlan`, before any archive/rename), so `qa_plan_final.md`, `task.json`, and the
  evidence manifest are all byte-identical after a halt.
- **`figma-pending` cleared by evidence arrival and nothing else** (G4) — enforced structurally by
  routing every clear through `shouldClearFigmaPending`, whose `captureArrived` input is set only
  by the recognizer or a successful pass-path capture.

## Open questions resolved during brainstorming

- **The deferred-evidence sentinel is not currently emitted verbatim (resolved: pin it).** Code
  reality: `promptBuilders.mjs:306` only loosely instructs the provisional writer to include "a
  line stating figma evidence is deferred to `--refine`" — it does NOT emit the exact token
  `DEFERRED EVIDENCE` the origin design's recognizer exclusion assumes. If the recognizer keyed on
  loose prose, a still-provisional `figma_metadata_<KEY>.md` could be mis-read as a real capture and
  clear the marker — the exact silent-strip bug this item kills. Resolution: introduce ONE shared
  sentinel constant, tighten the provisional-writer prompt to emit it verbatim, and key the
  recognizer's exclusion on the same constant. This adds a small edit to `promptBuilders.mjs`
  beyond the MASTER-SPEC 001 bullet list, justified because the recognizer cannot be deterministic
  without it (see scope-flag note below).
- **`loadState` must move above the gate (resolved).** `state` is currently loaded at
  `refine.mjs:596`, after the no-op gate. The gate needs `task.provisional` (skip decision) and
  `task.seed_figma_url` (probe), so the state read moves ahead of the gate. `loadState` is a pure
  snapshot read, so the move is mechanical and side-effect-free.
- **Halt renderer reuse (resolved: extract + parameterize).** Origin §6 requires "the same
  renderer and remediation text as phase 0.5," and §10 requires the refine halt to "name the
  expected pattern so a misnamed capture is self-diagnosable." Resolution: extract
  `haltBlock`/`describeHaltReason` from `runPhase0_5.mjs` into a shared pure function taking the
  phase id and an optional extra-remediation line; phase 0.5 passes `phase0_5` and no extra line,
  refine passes `refine` and the expected-`context/`-capture-pattern line. One renderer, no
  duplication.
- **Halt-on-no-op is intended (resolved).** Because the gate precedes the no-op gate, a
  marker+unreachable+no-flag invocation halts (exit 3) even when the surrounding evidence is
  unchanged. This is correct: the pending marker means the plan is PROVISIONAL and owes evidence;
  a bare re-run without resolving access or passing the flag should surface the unresolved state,
  and it is fully resumable (fix access, or pass `--allow-provisional-ux`).
- **Degenerate state — marker present but `seed_figma_url` empty (resolved, safe by
  construction).** The `figma-pending` marker is only stamped by phase 0.5, which runs only when a
  Figma URL was supplied, so this should not occur. Defensively, if it does, `decidePreflight`
  returns `skip` for an empty URL; `captureArrived` stays false, so `shouldClearFigmaPending`
  returns false and the marker is never stripped. The gate does not probe an empty URL — it
  proceeds retained (provisional-like), keeping G4 intact.
- **`captureArrived` on the pass path (resolved).** After a successful phase-1 Figma re-dispatch
  writes `figma_metadata_<KEY>.md` with the sentinel removed, `captureArrived` is derived by
  re-evaluating the recognizer (or set true on confirmed capture) so the commit-phase clear fires;
  a failed capture leaves it false → marker retained → halt.

### Could not resolve from MASTER-SPEC + origin design alone

- **Scope flag (not a blocker):** the MASTER-SPEC 001 bullet list does not name
  `promptBuilders.mjs`, yet recognizer determinism requires pinning the deferred-evidence sentinel
  there (one small prompt edit). I resolved this as in-scope for item 001; flagging it so the
  orchestrator/operator is aware item 001 touches one file beyond the literal bullet list.
- **Exact phase-1 Figma re-dispatch entry point:** origin §5/§10 settle the *mechanism* ("re-dispatch
  the phase-1 Figma evidence leg — reuse the pure prompt builder in `promptBuilders.mjs` + refine's
  existing `runSingleAgent` plumbing, output `figma_metadata_<KEY>.md`"), but the precise
  agentName / prompt-builder function to invoke for a Figma-*only* re-dispatch (vs the full phase-1
  source-family sweep) must be bound in the implementation plan against `promptBuilders.mjs` /
  `runPhase.mjs`. The approach is settled; only the exact symbol is deferred to planning.

## Resolved decisions

Grilled 2026-07-12 (`grill-with-docs`, autonomous — subagent auto-accepted its own recommended
answer per question; no user in loop). The grill's job here was domain-model alignment + doc
authoring, **not** relitigating the origin design's §10 (all §10 rows are SETTLED operator-approved
intent and were left intact). Every code line reference in this spec was cross-checked against HEAD
and found **accurate** — so no spec line required strikethrough correction.

- **Q1 — Is the pure browser-free arrival check a first-class domain term, distinct from the
  existing "UX preflight gate"?**
  A: Yes. Canonicalized as **Capture-arrival recognizer** (glossary). It is pure and browser-free;
  the pre-existing **UX preflight gate** is the *browser* leg (live CDP probe). The recognizer runs
  first; the probe is the fallback on no-arrival.
  Rationale: origin §10 "Refine gate order" mandates arrival-before-probe precisely so an
  operator's own-Chrome capture satisfies the gate without a live session — naming the two legs
  distinctly prevents conflation. Doc impact: CONTEXT.md term.

- **Q2 — The recognizer needs the *set* of new-or-changed `context/` files, but the existing
  `isRefineNoop` (`refine.mjs:69`) returns only a boolean. Contradiction?**
  A: No contradiction — clarification. The recognizer consumes the same two manifests already built
  at `refine.mjs:587-588` (`prevManifest` = persisted `refine_evidence_manifest.json`,
  `currManifest` = freshly hashed), but via a new pure keys-diff (added+changed keys → basenames),
  **not** `isRefineNoop`. It also filters the diff to `context/` entries only (the manifest also
  hashes spine inputs). Rationale: `isRefineNoop` is boolean-only by contract; a richer diff helper
  is additive and side-effect-free. Doc impact: none (implementation note for the plan).

- **Q3 — `promptBuilders.mjs:306` only loosely instructs "a line stating figma evidence is deferred
  to `--refine`" — is pinning a verbatim `DEFERRED EVIDENCE` sentinel in-scope for item 001?**
  A: Yes (confirmed against code — line 306 is loose prose, no verbatim token). Introduce ONE shared
  sentinel constant, tighten the provisional-writer prompt to emit it verbatim, and key the
  recognizer's exclusion on the same constant. Rationale: origin §10 "Capture recognizer" row makes
  the sentinel load-bearing; without a verbatim token a still-provisional `figma_metadata_<KEY>.md`
  could be mis-read as a real capture and clear the marker — the exact silent-strip bug this item
  kills. Doc impact: CONTEXT.md term **DEFERRED-EVIDENCE sentinel** + ADR-0016 consequence.

- **Q4 — Where does the single sentinel constant live so there is "no second literal" (AC-11)?**
  A: A single shared home imported by BOTH `promptBuilders.mjs` (writer) and the recognizer (a small
  shared constants module, exact path bound in planning). Rationale: two literals would drift; AC-11
  requires the recognizer to import the identical constant the writer emits. Doc impact: none beyond
  the term naming the constant.

- **Q5 — The clear at `refine.mjs:696` fires unconditionally today. Is arrival-gated clearing a
  named invariant?**
  A: Yes. Canonicalized as the **Clear-on-arrival contract** (design G4): `figma-pending` is cleared
  by evidence arrival and nothing else, enforced structurally by routing every clear through
  `shouldClearFigmaPending({markerPresent, captureArrived})`. Rationale: an operator supplement
  alone passes the no-op gate while Figma is unreachable, so unconditional clearing drops the banner
  with no evidence behind it. Doc impact: CONTEXT.md term + ADR-0016 (the ADR's central decision).

- **Q6 — Exit-3 (UX halt) vs exit-4 (parse-lint): a project convention worth pinning as domain
  language?**
  A: Yes. Verified: `refine.mjs:575` exits 4 (parse-lint), `runPhase0_5.mjs:34` exits 3 (UX halt);
  the refine UX gate reuses exit 3. Captured in the **Refine UX-evidence gate** glossary entry:
  the UX gate must never collapse into or shadow the parse-lint exit. Doc impact: CONTEXT.md term.

- **Q7 — Extracting `haltBlock`/`describeHaltReason` from `runPhase0_5.mjs` (AC-12): does it change
  phase-0.5's byte output?**
  A: No. The current renderer hardcodes `PHASE: phase0_5` (`runPhase0_5.mjs:69`); the shared function
  must keep phase 0.5 byte-identical (pass `phase0_5`, no extra line) and add `PHASE: refine` + the
  expected-`context/`-capture-pattern line for refine. Rationale: AC-17 requires phase-0.5 tests
  green after extraction. Doc impact: none (mechanical, covered by AC-12/AC-17).

- **Q8 — Any spec↔§10 or spec↔code contradiction that doc updates cannot resolve (would force
  Verdict: FAIL)?**
  A: **None.** Every §10 row maps cleanly onto the spec; the only edit beyond the literal MASTER-SPEC
  001 bullet list (the `promptBuilders.mjs` sentinel) is the spec's own surfaced scope-flag and is
  required by §10's "Capture recognizer" row. All pinned line references verified accurate at HEAD.
  Doc impact: none — Verdict PASS.

- **Q9 — Does this decision qualify for an ADR under the three-of-three rule?**
  A: Yes. Hard-to-reverse (changes marker-clear semantics + a cross-prompt sentinel contract a
  downstream recognizer depends on); surprising (a future reader sees refine mirror phase 0.5 and
  clear the marker only on arrival, and will ask why not the old unconditional clear); real
  trade-off (unconditional clear was the prior deliberate behavior; arrival-gated clear + a hard
  halt was chosen over the simpler path). Doc impact: **ADR-0016** created.
