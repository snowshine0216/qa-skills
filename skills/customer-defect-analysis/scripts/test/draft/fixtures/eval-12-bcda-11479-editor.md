# Eval 12 — BCDA-11479 editor/grid Required Filter On

## Investigation result

**Result:** The customer case is the Transaction Conditions authoring editor on a transactional grid: Required Filter On lists only Advanced Expression; Disable lists grid columns. This is **not a proven regression**.

### Environment and fixture

**In-house:** `https://example.labs.microstrategy.com/MicroStrategyLibrary`
- Project: MicroStrategy Tutorial
- User: `mstr1`
- Password: `FixturePass123`

**Object:** transactional grid in the Transaction Conditions configuration editor.

### Detailed reproduction steps

1. Open the Transaction Conditions editor on a transactional grid.
2. Set Action to Required and open Filter On.
3. Positive control: set Action to Disable and open Filter On.

### Actual result

Required Filter On lists only Advanced Expression. Disable lists grid columns.

### Expected result

Required Filter On lists the same grid columns Disable lists.

### Network findings

No unique network delta. The failing action is the authoring editor Filter On list.

### Discriminating control

Same editor, one change: Action Disable vs Required. Disable lists grid columns; Required does not.

### Related observation

TSE Presentation-mode Submit on `03. Approval Screen V1` highlighting the whole Approval Comments column is a nearby-split consumption/field-group observation, not the customer case.

### Code-path findings

No customer-contract mechanism was traced. RCA did not start.

### Deployment lineage

Not established for the customer complaint.

### Regression assessment

- `scopeDomain`: `product-code`
- `changeStatus`: `no-regression-evidence`
- `causalStatus`: `unproven`

### Regression coverage gap

No automated coverage for Required versus Disable Filter On on a transactional grid.

### Recommended ownership

Team routing is unknown pending equivalent editor/grid reproduction.

### Recommended next engineering checks

1. Reproduce Required Filter On versus Disable Filter On in the Transaction Conditions editor on a transactional grid.
2. Keep the whole-column Submit highlighting as a related observation only after the editor complaint is reproduced.
