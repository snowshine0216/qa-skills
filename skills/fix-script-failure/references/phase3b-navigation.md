---
name: phase3b-navigation
description: Navigation patterns for opening dossiers/reports — URL building, wait logic, loading spinner handling. Uses gstack browse ($B) as primary, MCP tools as fallback.
type: reference
---

# Phase 3b — Navigation Patterns

Uses gstack browse (`$B`) as the primary browser tool. Each section includes an **MCP fallback** note for environments where `BROWSER_MODE=mcp`.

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
$B goto "${baseUrl}app/${projectId}/${dossierId}"
```

After navigation, immediately snapshot to check what loaded:

```bash
$B snapshot -i
```

> **MCP fallback:** `navigate_page({baseUrl}app/{projectId}/{dossierId})` then `read_page()`.

## Waiting for the grid to appear

Wait up to **8 seconds** for the dossier grid:

```bash
# Wait for grid element (up to 8s default)
$B wait '[role="grid"]'
$B snapshot -i
```

Signs of successful load in the snapshot output:
- `grid` role element
- `columnheader` role elements
- `gridcell` role elements

If not visible after 8s, try a page reload:

```bash
$B reload
$B wait --load
$B snapshot -i
```

> **MCP fallback:** `read_page()` to check for grid elements. If not visible, use
> `run_playwright_code("await page.reload({ waitUntil: 'networkidle', timeout: 10000 })")`,
> then `read_page()` again.

## Loading spinner handling

If the snapshot shows a spinner or loading indicator (e.g. `img "Loading"`,
`progressbar`, or `status "Loading"`):

```bash
# 1. Wait 3 seconds
$B wait --networkidle

# 2. Snapshot again
$B snapshot -i

# 3. If spinner persists after 10s total, take screenshot and report
$B screenshot /tmp/fix-spinner-timeout.png
```

> **MCP fallback:**
> 1. `run_playwright_code("await page.waitForTimeout(3000)")` to wait 3s
> 2. `read_page()` again
> 3. If spinner persists after 10s total, `screenshot("/tmp/fix-spinner-timeout.png")` and report to user

## URL variations

| Scenario | URL pattern |
|----------|-------------|
| Standard dossier | `{baseUrl}app/{projectId}/{dossierId}` |
| Custom app | `{baseUrl}app/{appId}` (no projectId in path) |
| Report (not dossier) | `{baseUrl}app/{projectId}/{reportId}` — same pattern |
| Direct link with params | `{baseUrl}app/{projectId}/{dossierId}?...` — ignore params for navigation |

## If navigation hangs

`$B goto` may time out on slow environments. Recovery:

```bash
# Navigate with DOM content loaded (faster than full load)
$B js "await page.goto('${url}', { waitUntil: 'domcontentloaded', timeout: 15000 })"
$B wait --load
$B js "document.title"
```

Then verify the title matches the dossier name.

> **MCP fallback:**
> ```js
> // In run_playwright_code:
> await page.goto(url, { waitUntil: 'domcontentloaded', timeout: 15000 });
> await page.waitForTimeout(2000);
> return await page.title();
> ```

<!-- Added initial content from fix-script-failure skill authoring -->
