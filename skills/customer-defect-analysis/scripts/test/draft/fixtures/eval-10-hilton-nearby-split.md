# Eval 10 — Hilton nearby-split (sibling contamination)

## Investigation result

**Result:** The in-house fixture is a nearby metric-only control, not Hilton's Iconic KPI with Date trend. Reconstruction is borrowed from related ER BCDA-7633. This is **not a proven regression**.

### Environment and fixture

**In-house:** `https://example.labs.microstrategy.com/MicroStrategyLibrary`
- Project: MicroStrategy Tutorial
- User: `mstr1`
- Password: `FixturePass123`

**Object:** metric-only KPI reconstructed from related ER BCDA-7633, not the customer Iconic KPI.

### Detailed reproduction steps

1. Open the metric-only reconstruction.
2. Attempt to open the information window.
3. Record that the window never opens.

### Actual result

The metric-only information window never opens. That is not Hilton's Date-trend window-opens-empty symptom.

### Expected result

The customer Iconic KPI with Date trend opens an information window that is empty.

### Network findings

No customer-contract network capture. The reconstruction is borrowed.

### Discriminating control

A Date-trend Iconic KPI is the customer object; the metric-only KPI is a nearby split.

### Code-path findings

No customer-contract mechanism was traced. RCA did not start.

### Deployment lineage

Not established for the customer complaint.

### Regression assessment

- `scopeDomain`: `unresolved`
- `changeStatus`: `unresolved`
- `causalStatus`: `unresolved`

### Regression coverage gap

No equivalent customer-contract fixture or prior-good lineage is captured.

### Recommended ownership

Team routing is unknown pending an equivalent customer-contract reproduction.

### Recommended next engineering checks

1. Reproduce the customer Iconic KPI with Date trend whose information window opens empty.
2. Treat the nearby metric-only "window never opens" finding as a related-ER check, not this defect.
