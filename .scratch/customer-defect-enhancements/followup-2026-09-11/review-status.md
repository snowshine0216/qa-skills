# Follow-up design review status — 11 September 2026

Status: implementation approved, completed, and verified on `codex/cdt-introduction-lineage`. The restored investigation layout and every prototype file remain unchanged. Unrelated local evidence and scratch artifacts are excluded from the release and tracked in `TODOS.md`.

## Review artifacts

- [Discussion draft](enhancement-plan-draft.md): diagnosis, evidence contracts, metric fulfillment and seven proposed stages.
- [Metric worklist](metric-fulfillment.md): all 24 exact metric IDs, captured status/value, formula, source prerequisite, implementation reuse/new work, units and test anchors.
- [Acquisition and pilot](acquisition-and-pilot.md): six-case traceability pilot, source ownership/receipts, historical applicability, comparison gates and acceptance packet.
- [Design brief](design-brief.md): scope and design alternatives.
- [Prototype source and restart instructions](prototypes/dashboard-followup/README.md).
- Historical prototype instructions remain in its README. The production dashboard continues on port 4320; the frozen prototype is not part of this release.
- Initial recommendation was A as the landing page. After the user asked how existing Statistics fits, the revised proposal retains Statistics as portfolio overview/default landing, with A/B/C as connected views. That navigation proposal is not yet confirmed.

## User feedback received

The user rejected the assistant's investigation-summary interpretation and requested restoring the prior prototype so they can build a simple example first. The summary/filter iteration is withdrawn. Await the user's example before further investigation redesign. Its `investigation-summary-*` screenshots and filter snapshots are historical evidence of the rejected version, not the current design.

Revert completed: restored the prior three-ticket C workspace and removed summary/filter state and styles. Browser verification confirmed the old layout and zero console errors; each module passed syntax checking and `git diff --check` passed. Current screenshot: `investigation-reverted-desktop.png` in the evidence directory below.

The user subsequently explicitly requested continuing refinement of the overall enhancement plan while keeping this restored layout unchanged. Refined Statistics preservation, all metric producers, release-bundle publication, acquisition order and seven staged verification/coverage maps. No prototype/source/production edits in this refinement. Read-only independent audits confirmed Statistics semantics and all 24 metric definitions; a review finding about missing browser gates was resolved by keeping S3–S6 backend-only and deferring their presentation bindings to S7. S1/S2/S7 have explicit real-browser commands.

Planning verification: all local Markdown links in the three planning documents resolve; seven stages have milestone/branch/files/automated/eyeball/coverage-map sections; all referenced existing test paths exist; all 24 stored metric IDs are covered. Test discovery found 166 selected Vitest files and 42 existing Playwright tests (collection only, not test execution). New behavior requires new assertions. Hash comparison confirms all 14 prototype files unchanged. `git diff --check` passes.

## Verification performed this round

Used a real Playwright browser at 1440×1000 and 390×844. Visually inspected all three layouts and the additional released-feature subview. All four mobile views measured document scroll width 390 against viewport width 390; the matrix and case queue scroll inside their own regions.

Verified origin filtering (six earlier-source cases), BCDA-9507 detail and recorded PR20507 link, Open investigation preserving the selected case, source-matrix selection 25.08→25.12 showing BCDA-9507 and BCED-4705, A's two working tabs, 25.11 lineage inventory versus 25.12 full inventory, return to customer cases, metric definition open/close, and ArrowRight variant navigation. Other-release inventory does not relabel the fixed snapshot metric rail. B/C hide the inapplicable inventory selector.

Fixed a prototype syntax error and inert tab controls found during verification. The implementer individually checked every JavaScript module with `node --check`; final browser console reported zero errors and zero warnings. `git diff --check` passed. Production tests were not run: no production code was changed in this design round.

Evidence directory: `/Users/xuyin/Documents/Repository/qa-skills/output/playwright/customer-defect-trends-followup/2026-09-11/`. Key images: `prototype-a-desktop.png`, `prototype-b-desktop.png`, `prototype-c-desktop.png`, corresponding mobile images, and `prototype-a-features-desktop.png` / `prototype-a-features-mobile.png`. Text snapshots retain interaction results.

## Implementation verification — 12 September 2026

- Customer Defect Trends Vitest: 204 files / 1,306 tests passed.
- Chromium end-to-end and release-race coverage: 54 tests passed.
- Final introduction, lineage, acquisition, bundle and drilldown regression gate: 11 files / 108 tests passed.
- Production modules remain below the repository's 200-line limit; `git diff --check` passes.
- Repository-wide `npm test`: 2,466 Vitest files / 26,852 tests passed; 6 unrelated files / 7 assertions in the pre-existing temporary-Git fixture family failed, while isolation, 165 Bash tests, and cleanup passed. The same failure family reproduces on `origin/main`.
- Live acquisition recapture and the remaining evidence-pilot work are explicitly deferred in `TODOS.md`; missing evidence remains withheld rather than synthesized.

## Still open for discussion

1. Overall navigation and extent of the existing Statistics redesign; investigation design awaits the user's simple example.
2. Whether to retain the mixed-scope 509/67 ratio in secondary source-count context or remove it. It must not be presented as testing effectiveness or release escape rate.
3. First evidence pilot and the desired detail in its code/test/learning view. Recommended candidates: BCIN-6936/BCIN-6968→BCIN-9122 and BCDA-9507→DE332316/PR20507, plus one accepted same-release case.

The frozen prototype uses captured examples and explicit missing-data states. The August 2026 BCIN-9122 tests target Library26.09 and cannot establish historical25.11 execution. Accepted source linkage remains separate from causal proof. Those product decisions do not block the implemented evidence contracts or release-bundle safety.
