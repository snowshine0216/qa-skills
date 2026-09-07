# SAMPLE-2 — in-house inspect

## Investigation result

**Result:** Reproduced in-house. This is a **suspected regression**.

### Environment and fixture

**In-house:** `https://example.labs.microstrategy.com/MicroStrategyLibrary`
- Project: MicroStrategy Tutorial
- User: `mstr1`
- Password: `FixturePass123`

**Object:** name, id, folder, editor URL.

### Detailed reproduction steps

1. Open the object.
2. Resume if paused.
3. Positive control, then the failing click.
4. **Don’t Save** if the object is shared.

### Actual result

The supported action fails in-house.

### Expected result

The supported action succeeds.

### Network findings

No unique network delta.

### Discriminating control

FORMAT → Column size → All columns does not restore widths.

### Code-path findings

The guard rejects the action. Equivalent prior-good lineage is still missing.

### Deployment lineage

Not established.

### Regression assessment

- `scopeDomain`: `product-code`
- `changeStatus`: `suspected-regression`
- `causalStatus`: `proximal-mechanism`

### Regression coverage gap

No equivalent prior-good build is captured.

### Recommended ownership

Evidence-backed team recommendation.

### Recommended next engineering checks

1. Identify an equivalent prior-good build.
