# Task 1.2 implementation report

Status: DONE

## Summary

Glossary is restored as a first-class Knowledge Ops route. The navigation IDs and labels include `glossary`, the existing `renderGovernance.glossary` renderer is registered, direct `#/glossary` hashes select the route on startup, and navigation writes the route hash for reloadability. Unknown routes now render an explicit diagnostic instead of silently falling back to Inventory. Existing Glossary controller/API actions remain unchanged, including digest-bound selected-term update and archive targeting. Sync behavior and `dashboardJobsController.js` were not changed.

## Commits

- `0d23953f` — `fix(knowledge-dashboard): restore glossary route`

## Tests and command output

Red phase:

```text
$ npx vitest run tools/knowledge-dashboard/test/viewState.test.mjs tools/knowledge-dashboard/test/renderRegistry.test.mjs
Test Files  2 failed (2)
Tests       4 failed | 21 passed (25)
Failures: missing glossary navigation ID, missing routeFromHash export, Glossary route fell through to Inventory, and unknown route fell through to Inventory.
```

Focused green verification:

```text
$ npx vitest run tools/knowledge-dashboard/test/viewState.test.mjs tools/knowledge-dashboard/test/renderRegistry.test.mjs
Test Files  2 passed (2)
Tests       26 passed (26)
```

Required regression and adjacent verification:

```text
$ npx vitest run tools/knowledge-dashboard/test/viewState.test.mjs tools/knowledge-dashboard/test/renderRegistry.test.mjs tools/knowledge-dashboard/test/appStartup.test.mjs tools/knowledge-dashboard/test/operationControllers.test.mjs
Test Files  4 passed (4)
Tests       35 passed (35)
```

The same verification command emitted the existing jsdom warning:

```text
Warning: `--localstorage-file` was provided without a valid path
```

Diff verification:

```text
$ git diff --check
exit 0
```

## Changed files

- `tools/knowledge-dashboard/static/viewState.js`
- `tools/knowledge-dashboard/static/renderShared.js`
- `tools/knowledge-dashboard/static/render.js`
- `tools/knowledge-dashboard/static/app.js`
- `tools/knowledge-dashboard/test/viewState.test.mjs`
- `tools/knowledge-dashboard/test/renderRegistry.test.mjs`

## Concerns

- The full repository suite and headed browser suite were not run; verification was limited to the focused route/state/renderer tests, startup and controller regression tests, and diff checks.
- The existing jsdom local-storage warning is non-fatal and does not affect test results.
