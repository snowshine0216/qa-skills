---
name: phase3b-navigation
description: Navigation patterns for opening dossiers/reports in the VS Code internal browser — URL building, wait logic, loading spinner handling
type: reference
---

# Phase 3b — Navigation Patterns

## Standard dossier URL

```
{baseUrl}app/{projectId}/{dossierId}
```

- `baseUrl` — from the report header (e.g. `https://myenv.microstrategy.com/MicroStrategyLibrary/`)
- `projectId` — constant in the spec's `beforeAll` or constants file
- `dossierId` — constant in the spec's `beforeAll` or constants file

Example:
```
https://myenv.microstrategy.com/MicroStrategyLibrary/app/B7CA92F04B9FAE8D941C3E9B7E0CD754/E9AB379D11E8FD98B8C7AF8D965BAC6F
```

## Navigating to the dossier

```
navigate_page({baseUrl}app/{projectId}/{dossierId})
```

After navigation, immediately call `read_page()` to check what loaded.

## Waiting for the grid to appear

Wait up to **8 seconds** for the dossier grid. Signs of successful load in `read_page()`:
- `grid` role element
- `columnheader` role elements
- `gridcell` role elements

If not visible after 8s, try a page reload:

```js
await page.reload({ waitUntil: 'networkidle', timeout: 10000 });
```

Then `read_page()` again.

## Loading spinner handling

If `read_page()` shows a spinner or loading indicator (e.g. `img "Loading"`,
`progressbar`, or `status "Loading"`):

1. Wait 3s: `await page.waitForTimeout(3000)` via `run_playwright_code`
2. Call `read_page()` again
3. If spinner persists after 10s total, take a screenshot and report to user

## URL variations

| Scenario | URL pattern |
|----------|-------------|
| Standard dossier | `{baseUrl}app/{projectId}/{dossierId}` |
| Custom app | `{baseUrl}app/{appId}` (no projectId in path) |
| Report (not dossier) | `{baseUrl}app/{projectId}/{reportId}` — same pattern |
| Direct link with params | `{baseUrl}app/{projectId}/{dossierId}?...` — ignore params for navigation |

## If navigation hangs

`navigate_page` may time out on slow environments. Recovery:

```js
// In run_playwright_code:
await page.goto(url, { waitUntil: 'domcontentloaded', timeout: 15000 });
await page.waitForTimeout(2000);
return await page.title();
```

Then verify the title matches the dossier name.

<!-- Added initial content from fix-script-failure skill authoring -->
