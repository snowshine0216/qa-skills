# Stage 4 fixture accept — Escape + metrics

Not a live stamp. Production `:4320` / snapshot `2026-09-08T08-05-54-444Z` was not written. Automatic acceptance stays off.

- Temp output: `/tmp/cdt-s4-eyeball-hhfm` (`CURRENT` → `snap-s4-eyeball`)
- Two Features (`FEAT-1`, `FEAT-2`), two C (`BCFR-C001`, `BCFR-C002`)
- One human stamp: `acceptIntroduction --release 25.12 --key BCFR-C001 --feature FEAT-1`
- Served `127.0.0.1:4321` from that temp root (stopped after screenshots)

## Outcomes

| Feature | Escape |
|---|---|
| FEAT-1 | `escape` |
| FEAT-2 | `unresolved` (leftover untagged C) |

`changes-with-observed-escapes`: **computed 1** (numerator FEAT-1 / mature N 1). Missingness lists FEAT-2 `unresolved`. Not a silent 0/2.

Caption glossary still says unresolved is not no-known-escape.

## Eyeball artifacts

| # | File |
|---|---|
| E1 | [s4-escape.png](s4-escape.png) |
| E2 | [s4-metrics.png](s4-metrics.png) |

Copies also under `output/playwright/customer-defect-trends-release-cohort/`.
