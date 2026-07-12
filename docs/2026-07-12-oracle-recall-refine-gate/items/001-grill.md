Verdict: PASS

Subagent: opus
Questions resolved: 9
Docs touched:
  - CONTEXT.md (commit b265c10b)
  - docs/adr/0016-refine-mirrors-phase-0-5-ux-gate-figma-pending-cleared-on-arrival.md (created, commit b265c10b)
Spec refined: items/001-spec.md (commit b265c10b)

§10 contradiction surfaced: none. Every origin-design §10 row maps cleanly onto the spec; the
sole edit beyond the literal MASTER-SPEC 001 bullet list (pinning the `DEFERRED EVIDENCE` sentinel
in `promptBuilders.mjs`) is the spec's own surfaced scope-flag and is required by the §10 "Capture
recognizer" row. All pinned code line references (refine.mjs 81/596/692-697, run.sh 44-61/93,
promptBuilders.mjs 302-307, runPhase0_5.mjs, finalPlanHeader.mjs 37-53) were verified accurate at
HEAD, so no spec line required strikethrough correction.

## Resolved decisions

- Q: Is the pure browser-free arrival check a first-class domain term, distinct from the existing "UX preflight gate"?
  A: Yes — canonicalized as **Capture-arrival recognizer** (pure/browser-free); the pre-existing UX preflight gate is the browser probe leg. Recognizer runs first, probe is the no-arrival fallback.
  Rationale: origin §10 mandates arrival-before-probe so an operator's own-Chrome capture satisfies the gate without a live CDP session.
  Doc impact: CONTEXT.md term

- Q: The recognizer needs the set of changed context/ files but isRefineNoop returns only a boolean — contradiction?
  A: No — clarification. Recognizer reuses the two manifests already built at refine.mjs:587-588 via a new pure keys-diff (context/-filtered, /figma/i basenames), not isRefineNoop.
  Rationale: isRefineNoop is boolean-only by contract; a richer diff helper is additive and side-effect-free.
  Doc impact: none

- Q: promptBuilders.mjs:306 only loosely instructs the deferred-evidence line — is pinning a verbatim DEFERRED EVIDENCE sentinel in-scope for item 001?
  A: Yes (line 306 confirmed loose prose) — one shared sentinel constant, tighten the provisional-writer prompt to emit it verbatim, key the recognizer exclusion on the same constant.
  Rationale: without a verbatim token a still-provisional metadata file can be mis-read as a real capture and clear the marker — the silent-strip bug this item kills.
  Doc impact: CONTEXT.md term (DEFERRED-EVIDENCE sentinel) | ADR-0016

- Q: Where does the single sentinel constant live so there is "no second literal" (AC-11)?
  A: One shared home imported by both promptBuilders.mjs (writer) and the recognizer; exact module path bound in planning.
  Rationale: two literals would drift; AC-11 requires the recognizer to import the identical constant the writer emits.
  Doc impact: none

- Q: The clear at refine.mjs:696 fires unconditionally today — is arrival-gated clearing a named invariant?
  A: Yes — the **Clear-on-arrival contract** (design G4): figma-pending cleared by evidence arrival and nothing else, routed through shouldClearFigmaPending({markerPresent, captureArrived}).
  Rationale: an operator supplement alone passes the no-op gate while Figma is unreachable, so unconditional clearing drops the banner with no evidence behind it.
  Doc impact: CONTEXT.md term | ADR-0016 (central decision)

- Q: Exit-3 (UX halt) vs exit-4 (parse-lint) — a project convention worth pinning as domain language?
  A: Yes — refine.mjs:575 exits 4, runPhase0_5.mjs:34 exits 3; the refine UX gate reuses exit 3 and must never shadow the parse-lint exit.
  Rationale: distinct exit-code semantics are a load-bearing project convention (AC-17).
  Doc impact: CONTEXT.md term (Refine UX-evidence gate)

- Q: Extracting haltBlock/describeHaltReason from runPhase0_5.mjs (AC-12) — does it change phase-0.5's byte output?
  A: No — shared function keeps phase 0.5 byte-identical (PHASE: phase0_5, no extra line) and adds PHASE: refine + the expected-capture-pattern line for refine.
  Rationale: AC-17 requires phase-0.5 tests green after extraction.
  Doc impact: none

- Q: Any spec↔§10 or spec↔code contradiction that doc updates cannot resolve (would force FAIL)?
  A: None — every §10 row maps cleanly; the only beyond-bullet-list edit is required by §10 and already surfaced by the spec.
  Rationale: line references verified accurate at HEAD; §10 intent left intact.
  Doc impact: none — Verdict PASS

- Q: Does this decision qualify for an ADR under the three-of-three rule?
  A: Yes — hard-to-reverse (marker-clear semantics + cross-prompt sentinel contract), surprising (refine mirrors phase 0.5, clears only on arrival), real trade-off (unconditional clear was the prior deliberate behavior).
  Rationale: all three of hard-to-reverse + surprising + real-trade-off hold.
  Doc impact: ADR-0016 created
