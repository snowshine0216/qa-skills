# Campaign report — BCIN-S5

Generated: 2026-09-17T04:00:00.000Z

## Runs

| Run | Started | Finalized | Status | Plan | Segments | Counts | Invalidation |
|---|---|---|---|---|---|---|---|
| 20260917T010000Z-aaaaaaaa | 2026-09-17T01:00:00.000Z | 2026-09-17T01:30:00.000Z | completed | aaaaaaaaaaaa | 1 | pass 1 · fail 1 | active |
| 20260917T020000Z-bbbbbbbb | 2026-09-17T02:00:00.000Z | 2026-09-17T02:40:00.000Z | completed | aaaaaaaaaaaa | 2 | pass 1 · blocked 1 | active |
| 20260917T030000Z-cccccccc | 2026-09-17T03:00:00.000Z | 2026-09-17T03:20:00.000Z | invalidated | bbbbbbbbbbbb | 1 | pass 1 | invalidated (marker) |

## Scenarios (latest status)

| Scenario | Title | Latest | Provenance | Fixtures | Runs seen | Plan |
|---|---|---|---|---|---|---|
| scenario-01 | Edit keeps prompt answers | pass | 20260917T020000Z-bbbbbbbb · segment 1 | — | 2 | same |
| scenario-02 | Save As overwrite | fail | 20260917T010000Z-aaaaaaaa · segment 1 | RPT_NormalObjectPrompt__x02 | 1 | same |
| scenario-03 | Subscribe | blocked | 20260917T020000Z-bbbbbbbb · segment 2 | — | 1 | same |

## Invalidated runs

- 20260917T030000Z-cccccccc — invalidated (marker)
- invalidated-review-20260910T000000Z-deadbeef — invalidated_legacy (moved_md)
