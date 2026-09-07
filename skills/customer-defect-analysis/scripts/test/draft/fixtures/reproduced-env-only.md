# SAMPLE-4 — customer env only

## Investigation result

**Result:** Observed on the ticket environment only. This is **not a proven regression**.

### Environment and fixture

**In-house:** `https://example.labs.microstrategy.com/MicroStrategyLibrary`
- Project: MicroStrategy Tutorial
- User: `mstr1`
- Password: `FixturePass123`

**Ticket env:** `https://customer.example.com/MicroStrategyLibrary`
- Project: Customer Project
- User: `cust_user`
- Password: `FixturePass123`

**Object:** name, id, folder, editor URL.

### Detailed reproduction steps

1. Open the object on the ticket env.
2. Resume if paused.
3. Positive control, then the failing click.
4. **Don’t Save** if the object is shared.

In-house on the same build did not fail.

### Actual result

Widths did not change on the ticket environment.

### Expected result

Column widths persist after FORMAT → Column size → All columns.

### Network findings

No in-house network capture.

### Discriminating control

The same build in-house did not fail.

### Code-path findings

No code-level clue was established. The failure follows the customer configuration.

### Deployment lineage

Not established.

### Regression assessment

- `scopeDomain`: `environment-config`
- `changeStatus`: `no-regression-evidence`
- `causalStatus`: `unproven`

### Regression coverage gap

No automated coverage for the customer configuration path.

### Recommended ownership

Team routing is unknown pending configuration mapping.

### Recommended next engineering checks

1. Capture the configuration difference that changes the behavior.
