---
name: phase3b-navigation
description: Navigation patterns for opening dossiers/reports — URL building, wait logic, loading spinner handling. Uses playwright-cli via CDP attachment.
type: reference
---

# Phase 3b — Navigation Patterns

> **FALLBACK ONLY.** Default Phase 3 uses WDIO replay (see `phase3-wdio-replay.md`).
> Use this only when manual navigation is required (WDIO replay setup failed).

Uses `playwright-cli` attached to the user's running Chrome via CDP.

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

```bash
playwright-cli goto "${baseUrl}app/${projectId}/${dossierId}"
```

After navigation, snapshot to check what loaded:

```bash
playwright-cli snapshot
```

## Waiting for the grid to appear

```bash
# Check for grid element
playwright-cli --raw eval '() => !!document.querySelector("[role=\"grid\"]")'
playwright-cli snapshot
```

Signs of successful load:
- `grid` role element
- `columnheader` role elements
- `gridcell` role elements

If not visible, try a page reload:

```bash
playwright-cli eval '() => location.reload()'
playwright-cli snapshot
```

## Loading spinner handling

If snapshot shows a spinner or loading indicator:

```bash
# Wait for spinner to disappear (check periodically)
playwright-cli --raw eval '() => !document.querySelector("[role=\"progressbar\"], .loading-spinner")'
playwright-cli snapshot
```

If spinner persists after ~10s, take a screenshot and report:

```bash
playwright-cli screenshot /tmp/fix-spinner-timeout.png
```

## URL variations

| Scenario | URL pattern |
|----------|-------------|
| Standard dossier | `{baseUrl}app/{projectId}/{dossierId}` |
| Custom app | `{baseUrl}app/{appId}` (no projectId in path) |
| Report (not dossier) | `{baseUrl}app/{projectId}/{reportId}` — same pattern |
| Direct link with params | `{baseUrl}app/{projectId}/{dossierId}?...` — ignore params for navigation |

## If navigation hangs

```bash
# Navigate with domcontentloaded (faster)
playwright-cli eval 'async () => { await page.goto("${url}", { waitUntil: "domcontentloaded", timeout: 15000 }); return document.title; }'
playwright-cli snapshot
```

<!-- Updated to use playwright-cli instead of gstack browse -->
