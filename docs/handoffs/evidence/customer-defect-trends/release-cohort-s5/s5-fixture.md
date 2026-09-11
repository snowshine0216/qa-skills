# Stage 5 fixture — complete Metrics rows

Not a live stamp and not a recrawl. Production `:4320` / snapshot `2026-09-08T08-05-54-444Z` was not written. Automatic acceptance stays off.

- Temp output: `/var/folders/q8/l671j9ws635cvgzy3svvtgmcx2crw6/T/cdt-s5-eyeball-y1L26H` (`CURRENT` → `snap-s5-eyeball`)
- Two Features (`FEAT-1`, `FEAT-2`), two C (`BCFR-C001`, `BCFR-C002`), no introduction stamps
- Served `127.0.0.1:4321` from that temp root (stopped after screenshots)

## Metrics

Caption: `Metrics — Jira Release 25.12 · 2 features · 0/2 features with diffs`.

All 24 `METRIC_IDS` rows present. Unused coverage/churn/yield/infra rows are **withheld** with honest reasons (`undefined-until-diffs`, `no-requirement-inventory`, `missing-execution-input`, …). `customer-first-discovery-share` stays **deferred**. `proven-introduction-share` is **withheld** `not-cda-proof` / not-evaluable (not a computed 0). `known-before-release-escape-share` computed 0 is O/C with O=0. `direct-rework` computed 0 is no repair tags.

## Feature details

Both Features `unresolved`. Glossary still says unresolved ≠ no-known-escape. Churn cells `—`.

## Eyeball artifacts

| # | File |
|---|---|
| E1 | [s5-metrics.png](s5-metrics.png) |
| extra | [s5-features.png](s5-features.png) (unresolved glossary; not a plan E-row) |

Copies also under `output/playwright/customer-defect-trends-release-cohort/`.
