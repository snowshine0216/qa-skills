---
title: Capability Matrix — Test Fixture (missing-source-stanza)
type: domain
tags: [capability-matrix, advanced-sort, fixture]
source: legacy-capability-research/fixture-missing-source
status: draft
---

Synthetic fixture: the second stanza has no `source:` field at all. As of this benchmark,
`parseCapabilityMatrixStanzas` in `capabilityArticle.mjs` does NOT diagnose a missing `source:`
field as malformed — it parses `source: null` and returns `readStatus: 'ok'` with no
diagnostic. This fixture pins that observed (not modified) production behavior, and this
suite's own `stanzaMissingSourceIds` helper (a benchmark-only check, never wired into
production) demonstrates the gap is at least independently detectable.

## Capability matrix

```
id: xfunc-mode
values: quick-sort | rank-shortcut
axes: -
source: KB3 verified: 2026-07-13

id: platform-leg
values: Developer | old-Web
axes: -
```

## Unconfirmed

## Sources

- KB3 — https://example.invalid/kb3 (verified 2026-07-13)
