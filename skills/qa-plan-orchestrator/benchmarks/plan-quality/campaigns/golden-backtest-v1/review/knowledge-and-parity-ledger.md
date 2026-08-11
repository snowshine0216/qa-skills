# Knowledge, design, parity, and research ledger

## Design documents

`design_shadow` contains one complete Confluence export per case; `cutoff_clean`
marks this family N/A by design.

| Case | Design source | Exported body |
|---|---|---|
| BCVE-6124 | page `5954437310`, 26.09 Google Maps | 28,303 bytes, SHA `f56ef40c...a66d7` |
| BCFR-4963 | page `6442582234` | 39,163 bytes, SHA `8b3ea225...f0e990` |
| BCED-5432 | page `6456639687` | 21,119 bytes, SHA `0e269013...7a482` |

## Wiki retrieval

- BCVE-6124: 4 reviewed sources — `admin-modeling-application-url`,
  `context-menu-multi-selection-state-isolation-for-unselected-mosaic-models-BCIN-8729`,
  `import-prompt-progress`, and `language-preference-requires-relogin`.
- BCFR-4963: 5 reviewed sources — capability-matrix history-list,
  context-menu state isolation, import-prompt progress, session-timeout
  handling, and sortable element list.
- BCED-5432: 5 reviewed sources — capability-matrix history-list,
  context-menu state isolation, import-prompt progress, report-editor
  selectors, and sortable element list.

Zero-result case-key/title queries remain explicit in each query ledger. Every
selected article has a complete body, provenance URL, byte size, and digest.

## Capability / feature parity

BCVE-6124 and BCFR-4963 are pinned net-new features, so capability evidence is
explicitly N/A. BCED-5432 is a parity port and freezes required capability page
`6456639687` in both lanes (21,119 bytes, SHA
`0e26901337dd6cf14b56b5c9f05f3c3159cea42b5b2663c001573b5a35d7a482`).
No partial case-preparation request can replace the campaign's pinned feature
decision or erase this selector.

## Supplemental and deep research

| Case | Supplemental Confluence pages | Deep research |
|---|---|---|
| BCVE-6124 | `6252429596`, `6256132182` | Google Maps JavaScript API overview, SHA `68129f18...d20d7` |
| BCFR-4963 | `6442582234` | N/A — no pinned deep-research topic |
| BCED-5432 | `6169165951`, `6456639687` | N/A — no pinned deep-research topic |

The BCVE deep source is the reviewed body from
`https://developers.google.com/maps/documentation/javascript/overview`, selected
by the pinned query `Google Maps JavaScript API documentation
site:developers.google.com/maps`.

## Cross-functional retrieval

All six lane captures used the exact pinned retrieval contract:
`type=cross_functional`, `min_overlap=2`, `include_universal=true`,
`production_only=true`, `limit=100`. The authoritative eligible selection was
empty for all cases. This is a valid complete result, not a missing family;
BCVE's provider ledger records 0 eligible and 44 rejected candidates.

`knowledge_pack` is explicitly N/A for all cases because no campaign task has a
`knowledge_pack_key`.
