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

## Round 1 review fix

Status: DONE

Reviewer finding 1 was fixed in `viewState.js`: route parsing now validates the complete `#/route` fragment, permits only an optional query string, catches malformed percent-encoding, and returns an unknown diagnostic value for malformed or extra-segment routes such as `#/%` and `#/glossary/extra`. Task 1.1 startup diagnostics and sync behavior were preserved.

Reviewer finding 2 was fixed with real-path regressions. The app-startup test loads `app.js` against a mocked API at `#/glossary` and verifies the Company glossary heading and seeded `DDA` term. The controller/API test calls `chooseGlossaryAction('update', 'DDA')`, saves through the real governance controller, and verifies `mutateGlossary` receives `abbreviation: 'DDA'` and the selected expansion.

### Round 1 tests and command output

Red phase:

```text
$ npx vitest run tools/knowledge-dashboard/test/viewState.test.mjs tools/knowledge-dashboard/test/renderRegistry.test.mjs
Test Files  1 failed (1)
Tests       1 failed | 27 passed (28)
URIError: URI malformed
at routeFromHash tools/knowledge-dashboard/static/viewState.js:6:18
```

Focused green verification:

```text
$ npx vitest run tools/knowledge-dashboard/test/viewState.test.mjs tools/knowledge-dashboard/test/renderRegistry.test.mjs
Test Files  2 passed (2)
Tests       28 passed (28)
```

Required regression and adjacent verification:

```text
$ npx vitest run tools/knowledge-dashboard/test/viewState.test.mjs tools/knowledge-dashboard/test/renderRegistry.test.mjs tools/knowledge-dashboard/test/appStartup.test.mjs tools/knowledge-dashboard/test/operationControllers.test.mjs
Test Files  4 passed (4)
Tests       37 passed (37)
```

The full focused command emitted the existing jsdom warning twice:

```text
Warning: `--localstorage-file` was provided without a valid path
```

Diff verification:

```text
$ git diff --check
exit 0
```

### Round 1 changed files

- `tools/knowledge-dashboard/static/viewState.js`
- `tools/knowledge-dashboard/test/viewState.test.mjs`
- `tools/knowledge-dashboard/test/renderRegistry.test.mjs`
