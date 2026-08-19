# Run dashboard phase I/O and operator-halt design

**Date:** 2026-08-19

**Status:** Approved by the operator on 2026-08-19 (every operator-ask halt).

**Reproduction:** `qa-plan-orchestrator` / `BCVE-8232` / `20260819T053939Z-744b751c`.
That run is immutable evidence. Do not rewrite it. New traces must be honest;
the dashboard must project the same truth onto this existing trace.

## Purpose

Phase cards currently dump copies and retouches as if they were that phase’s
outputs, and operator questions are recorded as failures. Fix both.

## Why this run looks wrong

### Overloaded Phase 7 outputs

`github_diff_BCVE-8232.md` is a Phase 1 material output
(`context/github_diff_BCVE-8232.md`, sha `a15a655f…`, 8112 bytes). The bytes
never changed.

Phase 7 still lists that basename because wiki compile **copies the run into**
`.staging/wiki/qa-plan-orchestrator/BCVE-8232/`. Capture then declares every new
path under that tree as Phase 7 `out`. The producer contract agrees
(`.staging/wiki/` → phase7 diagnostic). The dashboard shows **basename only**,
so a staging clone of Phase 1 evidence reads as a Phase 7 product.

The same pattern hit Dynamic-template-v5 analyze: `prepareLiveSnapshot` copies
evidence to `sources/context/github_diff_BCVE-8232.md`, and capture attributes
the copy to `phase_v5_analyze`.

### Feature decision marked failed

Phase 2.5 opened at 06:02:26Z with no decided `feature_type` /
`capability_applicability`. ADR 0025 correctly halted
(`HALT_ROUTING_UNCONFIRMED`). `persistPhaseHalt` wrote `phase_halt` with
`status: failed` and the stage closed `lifecycle: fail`.

About 24 minutes later the operator answered `parity of BI Web`. Resume stamped
`feature_type=parity-port`, `legacy_reference=BI Web`,
`capability_applicability=required` by **overwrite**. There is no ask → answer
chain. After the later close, the dashboard treats attempt 1 as a failure that
was recovered from, not a question that was answered.

## Contract

### Phase outputs

An output row is this phase’s **material work**, not a clone of an earlier
artifact.

A file is a copy, not a new output, when:

- its sha256 already appears as an earlier phase’s `out` at a different path, or
- its path is under `.staging/wiki/` or `sources/` and its basename matches an
  earlier non-copy `out`.

Copies may remain on the artifact panel as diagnostic. They must not appear in
the phase card’s primary Outputs list; they belong on that phase’s **Inputs**
list as consumed evidence. `qa_plan_final.md`, wiki article
snapshot, classifier staging receipts, and `llm_compile_output.md` stay Phase 7
outputs.

Capture must not declare copy paths as material `out` (declare them `in`).
Historic traces keep their bytes; the view model projects first-producer +
copy-as-input.

### Operator halt

Any halt that asks the operator to answer or confirm is **halted**, not failed:

- `HALT_ROUTING_UNCONFIRMED`
- `HALT_DESIGN_LINK_UNCONFIRMED`
- `HALT_UX_PREFLIGHT`
- `HALT_COLLAPSE_UNCONFIRMED`
- `HALT_CAPABILITY_DISCOVERY_PROPOSED`
- structured `HALT_REASON` / `NEXT_ACTION` operator stops (including validator
  repair-required)

Mechanical crashes without that ask shape stay `failed`.

While waiting: step `phase_halt` status `halted`; stage disposition `halted`
(amber). After a complete answer: append a decision-chain `answered` event;
later close is not “recovered from failure”. Failed only if the question is
still unanswered when the run is abandoned.

Decision chain is append-only on `run.json` (`asked` then `answered`). Latest
snapshot fields remain for reports.

## Verification

- Phase 7 Outputs for the BCVE-8232 fixture must not include
  `github_diff_BCVE-8232.md`.
- Phase 2.5 operator-ask must render `halted`, not `failed`.
- Answering `parity of BI Web` appends a chain event and must not leave the
  halt as a recorded failure.
- `npm test` for the touched trace, QPO halt, and dashboard tests.
