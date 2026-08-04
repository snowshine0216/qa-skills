# Stage 2 Verification — Inventory, Details, and Exact References

**Branch:** `codex/knowledge-ops-design-source-s2`

**Design contract:** `knowledge-ops-console` / `2026-08-04-v1`

**Verified:** 2026-08-04

## TDD evidence

- Unit red: both new suites initially failed to import the missing inventory selector and reference reader modules.
- Unit green: classification, rejected visibility, system pinning, deterministic filtering/sorting, selection preservation, exact chunk completion, full-file digests, unknown IDs, traversal, symlink, and missing-file handling pass.
- Browser red: the first 18-point pass exposed an async redraw that stole modal focus and a nested-close path that returned focus to the document body.
- Browser green: modal activation now occurs after the final draw and close restores the nested control or originating inventory row.

## Automated verification

| Check | Result |
|---|---|
| Inventory/reference/view state | 3 files passed, 30 tests passed. |
| Focused dashboard readers/server surface | 5 files passed, 42 tests passed. |
| Desktop MX-01 Stage 2 contract | 18/18 passed, zero retries. |
| Mobile/light MX-05 Stage 2 contract | 18/18 passed, zero retries. |
| Patch hygiene | `git diff --check` exited 0. |
| Full repository release gate | Vitest: 1,507 files passed and 1 skipped; 17,652 tests passed and 12 skipped. Isolation: 12 suites. Bats: 151 with 2 intentional skips. Cleanup: 13 passed. |

## Browser evidence

| State | Artifact | Inspection |
|---|---|---|
| Desktop inventory | `output/playwright/knowledge-ops/v1/production/stage-2-inventory-MX-01.png` | Six frozen operator records, status summary, filters, and readable dense rows have no clipping or horizontal overflow. |
| System included | `output/playwright/knowledge-ops/v1/production/stage-2-system-included-MX-01.png` | Two read-only system files are visibly pinned above operator artifacts and the adjacent toggle explanation is noticeable. |
| System detail | `output/playwright/knowledge-ops/v1/production/stage-2-system-detail-MX-01.png` | Read-only identity is explicit and no Review tab or decision action is rendered. |
| Exact manifest | `output/playwright/knowledge-ops/v1/production/stage-2-exact-manifest-MX-01.png` | The tracked all-source manifest is legible in an internally scrollable topmost modal with digest and byte count. |
| Domain content mobile/light | `output/playwright/knowledge-ops/v1/production/stage-2-domain-knowledge-MX-05.png` | The near-full-width sheet keeps tabs and exact JSON readable without copied QA-plan structure. |

The listed captures were opened at original resolution. The selected desktop and mobile states are visually coherent with the accepted oracle: the control hierarchy is clear, system rows are visually separated, modal content owns the viewport, and exact source bodies remain readable.

## Milestone result

Inventory now enumerates the 74 operator artifacts under the canonical `knowledge/` corpus instead of the former 188-record source/golden mixture. System indexes and manifests are optional, pinned, read-only, excluded from retrieval/review, and open exact content. Artifact and nested reference windows restore focus and preserve the operator’s list context.

Release `0.16.14.0` passed all four repository gates.
