---
title: Capability Matrix — Test Fixture (valid)
type: domain
tags: [capability-matrix, advanced-sort, fixture]
source: legacy-capability-research/fixture-valid
status: draft
---

Synthetic fixture article for the capability-article offline benchmark (plan 2026-07-16 v5,
Item 6.2) — NOT the real flagship article. Matches the real article's stanza grammar exactly
so the production parser (`capabilityArticle.mjs`) treats it identically. No overlap between
the machine block and `## Unconfirmed`.

## Capability matrix

```
id: metric-data-type
values: Integer | Text | HTML
axes: rows|columns
source: KB1 verified: 2026-07-13

id: grid-metric-position
values: top | bottom
axes: -
source: KB2 verified: 2026-07-13
```

## Unconfirmed

- id: grid-metric-position:middle
  reason: not enumerated in any legacy source (fixture)

## Sources

- KB1 — https://example.invalid/kb1 (verified 2026-07-13)
- KB2 — https://example.invalid/kb2 (verified 2026-07-13)
