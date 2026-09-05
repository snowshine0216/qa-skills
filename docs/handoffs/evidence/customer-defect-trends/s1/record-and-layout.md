# Stage 1 E1 — structured layout + fixture records

Captured 2026-09-04 during /stage-done. Fixture refresh, synthetic keys, no live Jira.

## Layout rules (excerpts)

- `<primary>/output/customer-defect-trends` present in structured-layout.md: **True**
- `output/customer-defect-triage` present in structured-layout.md: **True**
- `~/.qa-skills` present in structured-layout.md: **True**
- `Tests inject `--output-dir`` present in structured-layout.md: **True**

## Fixture refresh

- records written: 8
- keys: BCDA-S001, BCED-S001, BCED-S002, BCFR-S001, BCFR-S002, BCFR-S003, BCIN-S001, BCVE-S001

## Sample record `BCFR-S001.json`

```json
{
  "schemaVersion": "customer-defect-trends-record/v1",
  "key": "BCFR-S001",
  "project": "BCFR",
  "defectRelease": "Unscheduled",
  "escalated": false,
  "regression": false,
  "issueCategory": "Functionality",
  "deliverySurface": [],
  "capability": [],
  "rcaClass": null,
  "rcaGist": null,
  "created": "2026-01-01T00:00:00.000Z",
  "firstToDoneAt": "2026-01-12T08:00:00.000Z",
  "statusCategory": "done",
  "overlay": {
    "deliverySurfaceAcceptedAt": null,
    "capabilityAcceptedAt": null,
    "rcaAcceptedAt": null
  }
}
```

## Spec §8 checks on all fixture records

- BCDA-S001: overlays empty=True; created=2026-03-05T00:00:00.000Z; firstToDoneAt=2026-03-09T00:00:00.000Z; forbidden keys=none; defectRelease='Never'
- BCED-S001: overlays empty=True; created=2026-03-01T00:00:00.000Z; firstToDoneAt=None; forbidden keys=none; defectRelease='26.07'
- BCED-S002: overlays empty=True; created=2026-04-03T00:00:00.000Z; firstToDoneAt=2026-04-05T00:00:00.000Z; forbidden keys=none; defectRelease='Patch'
- BCFR-S001: overlays empty=True; created=2026-01-01T00:00:00.000Z; firstToDoneAt=2026-01-12T08:00:00.000Z; forbidden keys=none; defectRelease='Unscheduled'
- BCFR-S002: overlays empty=True; created=2026-02-01T00:00:00.000Z; firstToDoneAt=2026-02-18T12:00:00.000Z; forbidden keys=none; defectRelease=''
- BCFR-S003: overlays empty=True; created=2026-04-02T00:00:00.000Z; firstToDoneAt=2026-04-04T00:00:00.000Z; forbidden keys=none; defectRelease='25.06.01'
- BCIN-S001: overlays empty=True; created=2026-04-01T00:00:00.000Z; firstToDoneAt=None; forbidden keys=none; defectRelease=''
- BCVE-S001: overlays empty=True; created=2026-03-10T00:00:00.000Z; firstToDoneAt=2026-03-12T00:00:00.000Z; forbidden keys=none; defectRelease='Urgent Research'
