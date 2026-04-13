---
name: phase4-playwright-snippets
description: UI inspection snippets — tooltip hover, context menu extraction, screenshot. Uses gstack browse ($B) as primary, MCP Playwright as fallback.
type: reference
---

# Phase 4 — UI Inspection Snippets

Uses gstack browse (`$B`) as the primary browser tool. Each section includes an **MCP fallback** note for environments where `BROWSER_MODE=mcp`.

> **MCP note:** When using MCP `run_playwright_code`, always use a `return` statement — `console.log` output is not visible. Only `return` values are surfaced.

## Tooltip hover + read

```bash
# Hover over the element to trigger tooltip
$B hover '.mstrd-TemplateIcon'

# Wait briefly for tooltip to appear
$B wait '.ant-tooltip:not(.ant-tooltip-hidden)'

# Snapshot to see tooltip text inline as "tooltip '...' [ref=eN]"
$B snapshot -i

# Or extract tooltip text directly
$B js "document.querySelector('.ant-tooltip:not(.ant-tooltip-hidden) .ant-tooltip-inner')?.textContent"
```

> **MCP fallback:**
> ```js
> // In run_playwright_code:
> const icon = page.locator('.mstrd-TemplateIcon').first();
> await icon.hover();
> await page.waitForTimeout(2000);
> const tip = await page.locator('.ant-tooltip:not(.ant-tooltip-hidden) .ant-tooltip-inner').textContent();
> return tip;
> ```
> Alternatively, use `read_page()` after hover — the snapshot shows tooltips inline.

## Context menu extraction

```bash
# Snapshot to see menu items with @e refs
$B snapshot -i

# Or extract menu items as JSON
$B js "JSON.stringify([...document.querySelectorAll(\"div[class*='mstrd-ContextMenu-item'] a:not(.disabled) div, div[class*='mstrmojo-ui-Menu-item-container'] a:not(.disabled) div\")].map(el => el.textContent.trim()).filter(Boolean))"
```

If that returns nothing, try the broader fallback:

```bash
$B js "JSON.stringify([...document.querySelectorAll(\"[role='menuitem'], [class*='Menu-item'] [class*='label'], [class*='menu'] li\")].map(el => el.textContent.trim()).filter(Boolean))"
```

> **MCP fallback:**
> ```js
> // In run_playwright_code:
> const items = await page.$$eval(
>   "div[class*='mstrmojo-ui-Menu-item-container'] a:not(.disabled) div",
>   els => els.map(el => el.textContent.trim()).filter(Boolean)
> );
> return JSON.stringify(items);
> ```
> Broader fallback:
> ```js
> const items = await page.$$eval(
>   "[role='menuitem'], [class*='Menu-item'] [class*='label'], [class*='menu'] li",
>   els => els.map(el => el.textContent.trim()).filter(Boolean)
> );
> return JSON.stringify(items);
> ```

## Screenshot for evidence

```bash
$B screenshot /tmp/fix-script-failure-menu.png
```

Then use the **Read tool** on `/tmp/fix-script-failure-menu.png` to inspect it visually.

For annotated screenshots with element labels:

```bash
$B snapshot -i -a -o /tmp/fix-annotated.png
```

> **MCP fallback:**
> ```js
> // In run_playwright_code:
> await page.screenshot({ path: '/tmp/fix-script-failure-menu.png' });
> return 'screenshot saved';
> ```
> Then `view_image('/tmp/fix-script-failure-menu.png')` to inspect it.

## Before/after diff

```bash
# Take baseline snapshot
$B snapshot -i

# ... perform action ...

# Diff against baseline — shows exactly what changed
$B snapshot -D
```

> **MCP fallback:** Call `read_page()` before and after the action, then manually compare the two outputs.
