# SAMPLE-2 — in-house inspect

## How to reproduce in-house

**Env:** in-house Library, Tutorial, user `mstr1`.

**Object:** name, id, folder, editor URL.

1. Open the object.
2. Resume if paused.
3. Positive control, then the failing click.
4. **Don’t Save** if the object is shared.

## Workaround

None. Tried FORMAT → Column size → All columns; widths did not change.

## Classification and causal evidence

- Axes: `scopeDomain: product-code`; `changeStatus: suspected-regression`; `causalStatus: proximal-mechanism`.
- Conclusion: change history is `suspected-regression`; causation is `proximal-mechanism`.
- Expected contract evidence:
  - `requirements/supported-behavior.md`
- Observed facts:
  - `fact-1` The supported action fails in-house. — evidence: `inhouse/repro.png`
- Hypotheses:
  - `hyp-1` [viable] The guard prevents the action. — evidence: `src/guard.ts:10`
- Discriminating tests: none recorded.
- Mechanism:
  - `trigger` The user performs the supported action. — evidence: `inhouse/repro.png`
  - `guard-business-logic` The guard rejects the action. — evidence: `src/guard.ts:10`
- Candidate changes:
  - `guard-enforcement`: https://github.example/pr/10 — evidence: `analysis/pr-10.md`
- Evidence gaps:
  - Which equivalent prior-good build can establish the comparison?
  - How does the guard propagate to the persistence/output consumer?
