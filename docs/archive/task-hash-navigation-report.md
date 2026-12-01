# Hash navigation fix report

## Outcome

The knowledge dashboard now responds to browser hash changes between `#/inventory` and `#/glossary` after startup. The active view is updated, the loaded dashboard is redrawn, and `knowledge-ops-view` in `sessionStorage` follows the route.

Navigation-triggered hash assignments remain non-recursive because the `hashchange` handler persists the route without assigning `location.hash`.

## Regression coverage

Added a real app-startup regression test that loads the inventory dashboard, changes the browser hash to `#/glossary`, and verifies the `Company glossary` heading and persisted view.

## Verification

- `npx vitest run tools/knowledge-dashboard/test/appStartup.test.mjs tools/knowledge-dashboard/test/renderRegistry.test.mjs tools/knowledge-dashboard/test/viewState.test.mjs` — 3 files, 33 tests passed.
- `git diff --check` — passed.
