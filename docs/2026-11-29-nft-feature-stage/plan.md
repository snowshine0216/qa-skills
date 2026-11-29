# Plan: NFT Stage column

| # | Slice | Files | Verify |
|---|---|---|---|
| 1 | Stage model (pure): plan / run / explore stage + lastActivity per feature | `scripts/lib/ui/featureStage.mjs` | `test/ui/featureStage.test.mjs` |
| 2 | API: featureTable adds `stage`, `lastActivity`; explore-run lane names features | `featureTable.mjs`, `metrics/dims.mjs` | `test/ui/functionsApi.test.mjs` |
| 3 | explore-run lane + reader + receipt/family wiring; Jira feature keys include it | `lib/scorecard-ledger/lanes.mjs`, `readers/skills/exploreRun*.mjs`, `skillRunsIndex.mjs`, `collector/families.mjs`, `readers/jira/features.mjs` | `test/readers/skills/exploreRun.test.mjs`, skillRunsIndex test |
| 4 | Page: Stage + Last activity columns, pending cost cells, default order | `ui/js/render/fnFeatures.js`, `featureStage.js`, css | `test/ui/fnViews.test.mjs` |
| 5 | Real data: collect, API check of BCFR-6864 / BCIN-10748, unchanged metric values, Playwright desktop + mobile | — | `output/playwright/nft-stage-*.png` |
