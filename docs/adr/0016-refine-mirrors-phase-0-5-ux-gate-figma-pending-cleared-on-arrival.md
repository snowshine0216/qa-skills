# Refine mirrors the phase-0.5 UX gate; figma-pending cleared only on evidence arrival

The `--refine` verb (`skills/qa-plan-orchestrator/scripts/lib/refine.mjs` `runRefine`) gains a
step-0.5 **UX-evidence gate** — placed after the parse-lint gate (exit 4) and before the
evidence-hash no-op gate — that reuses the main workflow's phase-0.5 practice, and the marker
clear at `refine.mjs:696` becomes conditional on **observed Figma evidence arrival** instead of
firing unconditionally after any successful refine. This closes P2 of the
`2026-07-12-golden-oracle-recall-credit-and-refine-ux-gate-design.md` design (§5, §10): refining
with only an operator supplement while Figma is still behind the `/email_only` auth wall used to
silently strip the `figma-pending` marker and re-render `UX / Figma:` as if evidence existed.

## Why an arrival-first gate that mirrors phase 0.5 (not a bespoke refine check)

Design G3 requires `--refine` to apply *exactly* the main workflow's UX-evidence practice, so the
gate reuses the existing pure pieces — `captureFigmaProbe` (`figmaCapture.mjs`), `decidePreflight`
(`uxPreflight.mjs`), the `FQPO_ALLOW_PROVISIONAL_UX` escape — and the identical `HALT_UX_PREFLIGHT`
renderer, extracted from `runPhase0_5.mjs` into one shared pure function parameterized by phase id.
A second, subtly-different refine-only check would re-introduce exactly the phase-0.5/refine
divergence this item removes. But a live CDP probe is the *fallback*, not the first move: a capture
the operator made in their own already-authenticated Chrome (landed as a `context/` file) must
satisfy the gate **without** a live session, so a deterministic, browser-free **capture-arrival
recognizer** (manifest-diff over `context/` file hashes, `/figma/i` basename family) runs first and
the probe fires only on no-arrival.

## Why the clear is gated on arrival, and nothing else (G4)

The prior behavior cleared `figma-pending` unconditionally on the theory that "a successful refine
past the no-op gate means evidence changed, so a leftover marker is stale." That theory is false:
an operator supplement (a changed non-Figma `context/` file) is enough to pass the no-op gate while
Figma is still unreachable, so unconditional clearing drops the PROVISIONAL banner with no evidence
behind it. The clear now routes through the pure predicate
`shouldClearFigmaPending({markerPresent, captureArrived})` — TRUE only when both hold — whose
`captureArrived` input is set solely by the recognizer or a successful pass-path capture. Routing
*every* clear through one predicate makes G4 structural rather than a comment.

## Consequences

- **A new determinism dependency crosses a prompt boundary.** Recognizer correctness requires the
  provisional writer to emit a verbatim `DEFERRED EVIDENCE` sentinel into
  `figma_metadata_<featureId>.md`; today `promptBuilders.mjs:306` only instructs it in loose prose.
  This item pins one shared sentinel constant that both the prompt and the recognizer import — a
  small, deliberate edit to `promptBuilders.mjs` beyond the literal item bullet list, without which
  a still-provisional metadata file could be mis-read as a real capture and clear the marker.
- **A bare re-run of a provisional plan now halts (exit 3) instead of proceeding.** Because the gate
  precedes the no-op gate, `marker + unreachable + no-flag` halts even when the surrounding evidence
  is unchanged. This is intended: the pending marker means the plan still owes evidence, and the
  halt is fully resumable (fix access, or pass `--allow-provisional-ux`).
- **Probe-pass-then-capture-fail is a halt, never a silent proceed.** A probe that passes but a
  re-dispatched capture leg that then fails is rendered as `halt` (capture-failure reason, exit 3);
  the marker is never cleared on a failed capture — parity with the parent design's
  no-silent-Figma-degrade invariant.
- **Exit codes stay distinct.** 3 = UX halt (parity with phase 0.5), 4 = parse-lint (existing). The
  UX gate must never collapse into or shadow the parse-lint exit.
- **The `--refine` arm of `run.sh` gains `--allow-provisional-ux` parity** with the pipeline arm
  (`run.sh:93`), so an operator can flag-escape a refine halt exactly as they can a phase-0.5 halt.

Full design: `docs/superpowers/specs/2026-07-12-golden-oracle-recall-credit-and-refine-ux-gate-design.md` §5, §6, §10;
item spec: `docs/2026-07-12-oracle-recall-refine-gate/items/001-spec.md`;
glossary: `CONTEXT.md` — "Refine UX-evidence gate", "Capture-arrival recognizer", "DEFERRED-EVIDENCE sentinel", "Clear-on-arrival contract".
