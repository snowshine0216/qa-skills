# Stage 2 E1 — golden projection excerpt

Captured 2026-09-04 during Stage 2 implementation. Synthetic keys only. No customer text, ServiceNow ids, or live Jira.

**Good looks like:** calendar names chronological; standing starts `Never` and ends empty/`(empty)`; captions include “Done only; every resolution; waiting not subtracted” and “bar totals may exceed ticket count”.

## A2 CLI (`refresh` fixture → `project`)

Command:

```bash
bash skills/customer-defect-trends/scripts/run.sh refresh --output-dir DIR \
  --jira-fixture skills/customer-defect-trends/scripts/test/source/fixtures/population.json
bash skills/customer-defect-trends/scripts/run.sh project --output-dir DIR
```

Result: `projections/manager.json` exists; `schemaVersion` = `customer-defect-trends-manager/v1`; `strip.population` = 8 (record count). Overlay-empty fixture → ranking bars `[]` and caption `0 labeled; unlabeled 100%`.

### Strip (no issue keys)

```json
{
  "population": 8,
  "stillOpen": 2,
  "unlabeled": {
    "deliverySurface": { "labeled": 0, "unlabeled": 8, "unlabeledRate": 1 },
    "capability": { "labeled": 0, "unlabeled": 8, "unlabeledRate": 1 },
    "rcaClass": { "labeled": 0, "unlabeled": 8, "unlabeledRate": 1 }
  }
}
```

Ranking captions: `0 labeled; unlabeled 100%` (both tiers). Bars: `[]`. RCA mix: 7 closed members, unlabeledRate 1, no `Unknown` row.

### Series names

Calendar (chronological oldest → newest): `25.06.01`, `26.07`.

Standing (Never first, empty last): `Never`, `Patch`, `Unscheduled`, `Urgent Research`, `''`.

`26.07` is open-only: `nDone: 0`, `leadTime.medianDays` / `p75Days` null (aligned gap, bucket kept). Empty bucket volume 2 ≠ Unscheduled volume 1. Empty regression rate `1/2` (Yes / bucket volume, open+Done).

### Captions

- lead time: `Done only; every resolution; waiting not subtracted`
- ranking (page): `bar totals may exceed ticket count`

## Research 02 census (936 overlay-empty records, names+counts only)

`projectRecords(censusRecords())` — same series contract, not the A2 fixture.

Calendar (29 exact names, oldest → newest; `25.06` and `25.06.01` distinct; `27-H1` absent):

```
23.03 (11.3.9)
23.12 (11.3.12)
24.03
24.06
24.12
25.02
25.03
25.04
25.05
25.06
25.06.01
25.07
25.08
25.09
25.10
25.11
25.12
25.12.01
26.01
26.02
26.03
26.04
26.05
26.06
26.07
26.08
26.09
26.10
26.12
```

Standing (Never first; empty last even though empty 12 > `27-H1` 2; Unscheduled 31 ≠ empty 12):

| name | volume |
|---|---:|
| Never | 242 |
| Urgent Research | 99 |
| Unscheduled | 31 |
| Patch | 19 |
| Roadmap | 10 |
| 27-H1 | 2 |
| (empty) | 12 |

Strip: population 936, stillOpen 0, all three unlabeled rates 1. Ranking captions `0 labeled; unlabeled 100%`. RCA rows: the seven closed members, unlabeledRate 1.
