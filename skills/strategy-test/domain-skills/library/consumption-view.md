**Purpose:** Library consumption (view-mode) mechanics — reopen a saved object, Share/export, bookmarks, and the Auto Narratives text contract. Verified live on Library 26.x (stg-env, 2026-06).
**Related:** [./dashboard-authoring/README.md](./dashboard-authoring/README.md), [./report-authoring.md](./report-authoring.md), [../../interaction-skills/downloads.md](../../interaction-skills/downloads.md), [../../interaction-skills/mstrmojo-events.md](../../interaction-skills/mstrmojo-events.md)

## Reopen a saved object — quick-search, not the home grid

A freshly-saved object is NOT in the "Date Viewed" home grid (it sorts by view recency, and saving
does not count as viewing). Reopen via quick-search instead:

```js
// fill input[placeholder="Search"] with the object name, then click the matching result ROW —
// the clickable element is the enclosing `.mstrd-QuickSearchShortcutItem`, not the name label:
const row = [...document.querySelectorAll('.mstrd-QuickSearchShortcutItem-name')]
  .find(e => e.textContent.trim() === name)
  ?.closest('.mstrd-QuickSearchShortcutItem');
row.click();   // navigates to the object's consumption view
```

(When the object IS in the home grid, the navigating element is the `.mstrd-DossierItem-link`
anchor, not the visible name label.)

## Share menu / exports — the Share icon is a TOGGLE

The consumption-view toolbar controls are icon DIVs: Share `[class*=icon-tb_share]`, filter funnel
`[class*=icon-tb_filter]`, bookmark `[class*=icon-tb_bookmark]`. After an export, the Share menu
stays OPEN — a blind Share-icon click toggles it shut and breaks back-to-back exports. Click Share
only when the wanted item ("Export to Excel" / "Export to PDF") isn't already visible.

The export item opens an Export Settings dialog whose commit button is
`.mstrd-Button--hot.mstrd-Button--lg` (the PDF dialog also has a hot orientation toggle without
`--lg`, so require both classes). Clicking it triggers the download — capture it explicitly; the
browser's default download dir is not the run dir (see
[../../interaction-skills/downloads.md](../../interaction-skills/downloads.md)).

## Bookmarks

Bookmark icon → "Add New" → `input.mstrd-BookmarkInputBox-input` → Save. Scope the Save click to
`.mstrd-BookmarkInputBox` — the page has other "Save" buttons.

## Auto Narratives — read `.summary-container` only

The generated narrative text lives in `.summary-container`. Do NOT take the longest
`[class*=Summary]`/`[class*=narrative]` match: the outer `.autonarratives … has-header-banner`
wrapper is longer and its textContent appends a stale "Failed to generate auto narratives … try
again later" banner even after a successful generation — any error-text check against the wrapper
rejects a valid narrative. Poll `.summary-container`, require non-trivial length, and require the
text to be stable across two polls (streaming finished) before accepting.

## Evidence

ocu-sanity-test Part 1/2 bring-up, stg-env 26.x, cold-run validated 2026-06-09/10 (runs
`ocu_20260609_1357`, `ocu_20260610_1253`).
