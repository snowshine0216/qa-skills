# SAMPLE-4 — customer env only

## How to reproduce in-house

**Env:** ticket Library host (no matching in-house failure). Tutorial, user `mstr1`.

**Object:** name, id, folder, editor URL.

1. Open the object on the ticket env.
2. Resume if paused.
3. Positive control, then the failing click.
4. **Don’t Save** if the object is shared.

In-house on the same build did not fail.

## Workaround

None. Tried FORMAT → Column size → All columns; widths did not change.

## Classification and causal evidence

- Axes: `scopeDomain: environment-config`; `changeStatus: no-regression-evidence`; `causalStatus: unproven`.
- Conclusion: change history is `no-regression-evidence`; causation is `unproven`.
- Expected contract evidence: none recorded.
- Observed facts:
  - `fact-1` The failure occurs only with the customer configuration. — evidence: `customer-env/repro.png`
- Hypotheses:
  - `hyp-1` [viable] A configuration difference changes the behavior. — evidence: `analysis/config-comparison.md`
- Discriminating tests: none recorded.
- Mechanism: none recorded.
- Candidate changes: none recorded.
- Evidence gaps:
  - Which configuration difference changes the behavior?
