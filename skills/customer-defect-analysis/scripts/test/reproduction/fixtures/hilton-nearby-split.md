# Hilton nearby-split reproduction equivalence

Customer-complaint contract: Iconic KPI with Date trend. The information
window opens empty (`target-opens-empty`). Evidence lives on the original
ticket, not TSE reconstruction steps.

In-house observation: metric-only KPI whose information window never opens
(`target-does-not-open`), with an empty trend. That is a control against a
Date-trend customer object, not the customer fixture.

Load-bearing dimensions:

- `vizType`: mismatch — Iconic KPI with Date trend vs metric-only KPI
- `slots`: mismatch — Date trend vs empty trend
- `filtersAndParameters`: match — customer-applied date range and hotel filters
- `target`: match — information window
- `customerSymptom`: mismatch — `target-opens-empty` vs `target-does-not-open`

Outcome: `nearby-split`. This is not a customer reproduction and cannot start
diagnosis-only RCA.
