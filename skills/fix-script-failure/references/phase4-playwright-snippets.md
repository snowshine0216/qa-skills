---
name: phase4-playwright-snippets
description: Playwright code snippets for Phase 4 UI inspection — tooltip hover, context menu extraction, screenshot
type: reference
---

# Phase 4 — Playwright Snippets

Always use `run_playwright_code` with a `return` statement — `console.log` output
is not visible. Only `return` values are surfaced.

## Tooltip hover + read

```js
const icon = page.locator('.mstrd-TemplateIcon').first();
await icon.hover();
await page.waitForTimeout(2000);
const tip = await page.locator('.ant-tooltip:not(.ant-tooltip-hidden) .ant-tooltip-inner').textContent();
return tip;
```

Alternatively, use `read_page()` after hover — the snapshot shows tooltips inline
as `tooltip "..." [ref=eN]`.

## Context menu extraction

```js
const items = await page.$$eval(
  "div[class*='mstrmojo-ui-Menu-item-container'] a:not(.disabled) div",
  els => els.map(el => el.textContent.trim()).filter(Boolean)
);
return JSON.stringify(items);
```

If that selector returns nothing, try the broader fallback:

```js
const items = await page.$$eval(
  "[role='menuitem'], [class*='Menu-item'] [class*='label'], [class*='menu'] li",
  els => els.map(el => el.textContent.trim()).filter(Boolean)
);
return JSON.stringify(items);
```

## Screenshot for evidence

```js
await page.screenshot({ path: '/tmp/fix-script-failure-menu.png' });
return 'screenshot saved';
```

Then `view_image('/tmp/fix-script-failure-menu.png')` to inspect it.
