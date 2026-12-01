# Variants and oracles

## Variants

Each test case names one main path and optional variants. Variants represent a slightly different condition or input that follows the same pattern.

### Guidelines

- **Keep variants focused:** Each variant tests a specific condition change (e.g., different user role, different data state, different browser).
- **Allow pairwise or representative reduction only where stated:** If the plan says "test with 3 roles, but cover only admin and viewer to represent the matrix," that's documented and justified.
- **Do not use variants to hide case count:** The intent is to make the variant structure visible and auditable, not to mask explosion under a single case ID.
- **Unrun variants are gaps, not blocks:** If a case passed but some of its variants were not run (due to time, environment, or deliberate scoping), record them as Gaps in the final report, not as blockers.

### Example

```
TC-05 [P2] User with limited ACG can view assigned reports (Library / consumption; automate: yes)
Pre: Login as limited_user with ACG-role; Library home shows available objects.
1. Click **Browse Objects**.
   → List shows only assigned reports.
2. Repeat with analyst_user.
   → List shows analyst-scoped objects.
```

Variants "limited_user" and "analyst_user" are ordinary numbered steps. If only "limited_user" runs due to environment constraints, that's captured: "TC-05 passed (analyst_user variant not run)".

## Oracles

Expected results are observable UI or data outcomes. They must be traceable to a source.

### What counts as an oracle

- **Observable behavior:** "button is enabled", "list contains 3 items", "error message appears"
- **Acceptance criterion:** "feature gate is honored" or "On/Off state persists"
- **Design requirement:** "layout breaks below 768px" or "color matches brand palette"
- **Linked defect:** "regression case: BCIN-9999 must stay fixed"

### What does NOT count

- **Internal representation:** Do not require byte-identical CSV export, object-ID equality, or SQL query text unless the plan explicitly states why that internal equality is the requirement.
- **Control equality:** If the plan says "equivalent filter forms need not produce byte-identical SQL," trust that statement. The user's observable filter result is the oracle, not the SQL.
- **Implementation detail:** Database schema, config file format, or internal state is not an oracle unless user-visible behavior depends on it.

### Example

**Good oracle:**
```
TC-08 [P1] Filter by region narrows visible reports (Library / consumption; automate: yes)
Pre: Library shows 50 reports from multiple regions.
1. Click **Filter** > **Region** > select "EMEA".
   → List updates to show 12 EMEA reports.
```
The oracle is "list shows 12 EMEA reports" — the user-visible outcome.

**Problematic oracle:**
```
TC-08 [P1] Filter query is constructed correctly (Library / consumption; automate: yes)
Pre: ...
1. Apply filter.
   → Query produces: SELECT id, name FROM reports WHERE region = 'EMEA' AND ...
```
This oracle requires byte-identical SQL. Unless the plan says "SQL query equality is required because X," replace it with the observable outcome: "list shows EMEA reports."

### Discriminating fixtures

An oracle only proves something when a broken feature would look different.

- A sort or order check needs values that vary per row, not just a column of the right data type. `Count(Revenue){~+}` (always 1), `CurrentDate()` and `Concat("Cat_","Label")` are type-correct and constant, so ascending, descending and a no-op look identical.
- Date, DateTime and Time metrics built on functions read the execution clock, not the data, so they are constant by construction. Sorting on one needs a date/time fact that varies by row; MicroStrategy Tutorial has none, so such a case is blocked, not failed.
- When the baseline is already in ascending order, an ascending sort is a no-op. Sort descending first, then ascending as a real transition. A key that is order-isomorphic to another column (an HTML wrapper of the category name) cannot be told apart by row order; read the committed sort key instead.

## Coverage

When writing Coverage rows, reference case IDs and link each to its requirement. Do not leave coverage gaps because the variant count is large. Instead:

1. Group variants under one case ID.
2. If a variant is not tested, record it as a Gaps note on the final report (e.g., "TC-05 passed; analyst_user variant not run due to environment constraints").
3. Mark deliberately reduced sets with a reason in the plan (e.g., "pairwise: 3 roles reduced to 2 for time constraint").
