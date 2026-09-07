# SAMPLE-1 — in-house inspect

## Investigation result

**Result:** Reproduced in-house. This is a **proven regression**.

### Environment and fixture

**In-house:** `https://example.labs.microstrategy.com/MicroStrategyLibrary`
- Project: MicroStrategy Tutorial
- User: `mstr1`
- Password: `FixturePass123`

**Object:** Sample crosstab (`0200173071462A2430EC59B688711A6A`), Shared Reports / SAMPLE.

### Detailed reproduction steps

1. Open the editor URL.
2. Resume Data Retrieval once if paused.
3. Positive control: drag a working header.
4. Perform the failing action.
5. Close with **Don’t Save**.

### Actual result

The supported action fails on the first-bad build.

### Expected result

The supported action succeeds on the known-good build.

### Network findings

No unique network delta.

### Discriminating control

Reverting PR 10 restores the value with settings unchanged.

### Code-path findings

PR 10 selects the new serialization branch.

### Deployment lineage

Good `26.05.100` / first-bad `26.06.100`.

### Regression assessment

- `scopeDomain`: `product-code`
- `changeStatus`: `proven-regression`
- `causalStatus`: `established`
- introducing: https://github.example/pr/10; merge-date: `2026-08-10`

Introducing-change detail stays in this assessment, not a separate heading.

### Regression coverage gap

No automated coverage for the persisted-value reopen path.

### Recommended ownership

Evidence-backed team recommendation.

### Recommended next engineering checks

1. Add a focused validation test for the persisted value.
