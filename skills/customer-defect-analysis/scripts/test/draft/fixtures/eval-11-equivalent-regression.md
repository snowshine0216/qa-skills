# Eval 11 — equivalent customer-contract regression

## Investigation result

**Result:** Reproduced on an equivalent customer-contract fixture. This is a **proven regression**.

### Environment and fixture

**In-house:** `https://example.labs.microstrategy.com/MicroStrategyLibrary`
- Project: MicroStrategy Tutorial
- User: `mstr1`
- Password: `FixturePass123`

**Object:** Customer-contract Iconic KPI with Date trend, matching slots and symptom.

### Detailed reproduction steps

1. Open the equivalent customer-contract fixture.
2. Open the information window on the known-good build (passes).
3. Open the information window on the first-bad build (opens empty).

### Actual result

The information window opens empty on the first-bad build, matching the customer symptom.

### Expected result

The information window shows data on the equivalent known-good build.

### Network findings

No unique network delta. The failure follows the persisted output path.

### Discriminating control

Reverting the introducing change restores the window contents with settings unchanged.

### Code-path findings

The introducing change writes the empty window payload that the consumer reads on reopen.

### Deployment lineage

Good `26.05.100` / first-bad `26.06.100`. Equivalence compared to `customer-complaint-contract`.

### Regression assessment

- `scopeDomain`: `product-code`
- `changeStatus`: `proven-regression`
- `causalStatus`: `established`
- introducing: https://github.example/pr/10; merge-date: `2026-05-20`

Introducing-change detail stays in this assessment, not a separate heading.

### Regression coverage gap

No automated coverage for the Iconic KPI Date-trend information window.

### Recommended ownership

Evidence-backed team recommendation.

### Recommended next engineering checks

1. Add a focused validation test for the Date-trend information window contents.
