# Stage 7 Verification — Full Design Parity and Release Evidence

**Branch:** `codex/knowledge-ops-design-source-s7`

**Design contract:** `knowledge-ops-console` / `2026-08-04-v1`

**Verified:** 2026-08-05

## TDD and regression evidence

- The first accessibility contract failed before `@axe-core/playwright` was installed, establishing the required red state. Axe then exposed insufficient contrast in the command hint and feedback primary action; both production and the committed HTML oracle now use accessible tokens.
- Initial light-theme execution found stale dark-only assertions, old Inventory selectors, and an old Journey selector. The contracts now derive the matrix theme and target the consolidated five-destination UI.
- Firefox initially failed before execution because its pinned browser binary was absent, then exposed a dossier timing assumption. The test now waits for the asynchronous modal before sending Escape and proves focus restoration.
- WebKit exposed native forward-Tab differences and screenshot-injected CSP noise. Focus containment is asserted using deterministic first/last trap boundaries, while application diagnostics are isolated from screenshot instrumentation.
- The long matrix exposed an asynchronous feedback-confirmation race in the complete Activity journey. Explicit confirmation and closed-dialog checkpoints passed three repetitions before the authoritative run.

## Automated verification

| Check | Result |
|---|---|
| Authoritative Playwright matrix | Exactly 72 distinct IDs × 9 projects = 648/648 passed in 7.1 minutes; zero retries, missing pairs, or unexpected IDs. |
| Matrix coverage | Desktop/tablet/mobile dark Chromium, desktop/mobile light Chromium, desktop/mobile Firefox, and desktop/mobile WebKit all passed. |
| Accessibility sweep | 20/20 destination/theme/viewport states passed with zero serious/critical Axe findings and zero horizontal overflow. |
| Evidence verifier | Design version, complete results, console diagnostics, failed requests, review manifest, and 11 representative screenshots validated. |
| Output confinement | Linked-worktree production root audit passed; path-policy and main-output boundary suites passed 11/11. |
| Full repository release gate | 1,511 Vitest files passed with 1 skipped; 17,685 tests passed with 12 skipped; 12 isolation suites, 151 Bats tests, and 13 cleanup assertions passed. |

## Runtime evidence

- Matrix manifest: `output/playwright/knowledge-ops/v1/results.json`
- Design version: `output/playwright/knowledge-ops/v1/design-version.txt`
- Console diagnostics: `output/playwright/knowledge-ops/v1/console.txt`
- Failed requests: `output/playwright/knowledge-ops/v1/failed-requests.json`
- Manual visual review: `output/playwright/knowledge-ops/v1/review-summary.md`
- Accessibility: `output/verification/playwright/knowledge-ops/v1/a11y.json`

## Eyeball verification

The 11 manifest screenshots were opened at original resolution. Dark and light desktop shells, mobile Inventory, active change request, blocked Sync diagnosis, Firefox evaluation dossier and Retrieval results, WebKit exact JSON and Activity, exact manifest content, and mobile feedback confirmation are readable, focused, unclipped, and free of horizontal body overflow. The light screenshot is the matrix-theme shell (`stage-1-shell-MX-02.png`), not the post-toggle dark state.

## Milestone result

The committed interactive HTML remains the design source of truth, and production parity now fails closed through a reproducible nine-project Playwright matrix. Evidence is complete, versioned, confined to main output, independently verifiable, and paired with a tracked human inspection record.

**Delivery:** PR [#640](https://github.com/xuyin_mstr/qa-skills/pull/640), squash-merged to `main`.
