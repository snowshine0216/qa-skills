**Purpose:** Library dashboard authoring Contents Panel / TOC (contentsPanel) - page and chapter menus, multi-selection, drag moves, load-free routing, and undo/redo verification. Use when operating or testing the Contents panel, especially BCDA-12126 / BCDA-12220.
**Related:** [./README.md](./README.md), [./pages-and-chapters.md](./pages-and-chapters.md), [../known-product-gaps.md](../known-product-gaps.md), [../../../interaction-skills/browser-session-routing.md](../../../interaction-skills/browser-session-routing.md), [../../_shared/drag-drop-failure.md](../../_shared/drag-drop-failure.md)

## Compare the visible TOC and header separately, not the URL or document title

```javascript
async page => page.evaluate(() => {
  const normalize = value => (value || '').replace(/\u00a0/g, ' ').trim();
  const toc = document.querySelector('.mstrmojo-TableOfContents');
  return {
    chapter: normalize(document.querySelector('.macro-current-chapter-name')?.textContent),
    page: normalize(document.querySelector('.macro-current-page-name')?.textContent),
    chapters: [...(toc?.querySelectorAll('.mstrmojo-VIPanelPortlet') || [])].map(chapter => ({
      title: normalize(chapter.querySelector('.title-text .mstrmojo-EditableLabel')?.textContent),
      pages: [...chapter.querySelectorAll('.item.unit')].map(row => ({
        title: normalize(row.querySelector('.txt')?.textContent),
        selected: row.classList.contains('selected'),
        displayed: row.classList.contains('current-display'),
      })),
    })),
    undo: document.querySelector('[data-feature-id="authoring-toolbar-undo"]')?.className,
    redo: document.querySelector('[data-feature-id="authoring-toolbar-redo"]')?.className,
  };
})
```

Scope page locators to `.mstrmojo-TableOfContents .item.unit:visible`; unscoped `.item.unit` can match hidden dataset controls. For repeated titles such as Page 1 or copied chapter pages, first scope to the intended chapter portlet. The `selected` class describes explicit selection; `current-display` and the header describe the rendered page. They are not interchangeable. Toolbar controls are DIVs: inspect the `disabled` class rather than relying only on Playwright `isEnabled()`.

Evidence: BCDA-12126 authoring exploration, 2026-11-11/12. URL/title could lag editing navigation. The loaded-hidden Insert Page exception below can also leave the visible page header stale.

## Open page/chapter menus with real pointer clicks; dismiss via the header

```javascript
async page => {
  const toc = page.locator('.mstrmojo-TableOfContents');
  const chapter = toc.locator('.mstrmojo-VIPanelPortlet').filter({
    has: page.locator('.title-text [aria-label="Chapter 1"]'),
  });
  const row = chapter.locator('.item.unit:visible').filter({
    has: page.locator('.txt').getByText('C1P2', {exact: true}),
  });
  await row.click({button: 'right'});
  const menu = page.locator('.mstrmojo-ui-Menu:visible .mtxt');
  await menu.first().waitFor({state: 'visible'});
  const labels = await menu.allTextContents();
  await page.locator('.macro-current-page-name').click();
  return labels;
}
```

| Target | Locator relative to the TOC | Observed menu |
|---|---|---|
| Page | `.item.unit:visible` with exact `.txt` | Insert Page, Duplicate Page, Format Page, Rename, Delete |
| Chapter | `.mstrmojo-VITitleBar[aria-label="Chapter 1"] .title-text` | Insert Page, Insert Chapter, Duplicate Chapter, Rename, Delete, Manage Access |
| Chapter three-dots | Scoped chapter portlet `.right-toolbar .item.mnu` | Same chapter menu in the baseline run |
| Blank area | Unoccupied space inside the TOC, located from its live bounding box | Insert Chapter, Insert Page |

Choose a command via `.mstrmojo-ui-Menu:visible .mtxt` plus exact text. Escape did not reliably dismiss these menus; clicking `.macro-current-page-name` did. Rename creates a visible `.mstrmojo-EditableLabel[contenteditable=true]` DIV: use `fill(newName)` then `press('Enter')`, and wait for the intended TOC title to change. Manage Access is read-only unless permission edits are explicitly requested; Cancel instead of Apply during exploration.

Evidence: baseline menu inventory, rename undo/redo, and Manage Access inspection on 2026-11-11. Recheck labels against the active locale/build.

## Gate expectations on the deployed feature, not the dashboard name

| Operation | Baseline before load-free feature | Upgraded feature observations / checks |
|---|---|---|
| Right-click non-displayed page/chapter | Selected and navigated before opening menu; confirmed expected by user | Menu opened without navigation or taskProc requests |
| Insert Page from hidden chapter | New page displayed after the command | Target chapter used; new page displayed; undo/redo restored membership and view |
| Duplicate Page from hidden chapter | Legacy route | Copy placed after its source and displayed; undo/redo restored membership and view |
| Format Page | Navigated to target and opened its format pane | Expect navigation only after choosing Format Page, not when opening the menu (26.12 design) |
| Delete non-displayed page | Baseline depended on right-click navigation | Intended page removed without changing displayed page |
| Delete Chapter | Confirmation before deleting its pages | Baseline confirmation/cancel and undo/redo verified; upgraded chapter deletion not recertified |

Context-menu Insert Page appended to the target chapter in these fixtures. Do not equate this with toolbar Add Page placement; inspect the resulting order. For filtered-source moves, branch on the clear-filtering warning: Cancel must preserve TOC and selection and submit no move task; retry the drop and Continue before asserting the move request and final state.

Evidence: pre-upgrade exploration 2026-11-11 and upgraded ACC run 2026-11-12. Exact upgraded build/commit was not independently identified; target release in the plan was 26.12. Missing new behavior on an older deployment is not itself a regression.

### Loaded-hidden Insert Page can leave the page header on the previous title

Visit a page in the target chapter, switch to another chapter, then right-click the hidden page or chapter and choose **Insert Page**. Compare the new row name, `current-display`, chapter header and visible canvas separately from `.macro-current-page-name`: the last one can still show the previous page's name. For the accepted regression exception, omit only the new page's header value when validating the inserted-page state, including history checkpoints that reuse it. Keep the TOC, canvas, error, Undo/Redo and explicit reopen checks, and keep header assertions for other pages. Report a pass with this exception as **inserted-page title not verified**, not as a title fix.

Evidence: BCDA-12220 WDIO cases 31/46 reproduced the mismatch from both menus on 2026-11-18; case 108 passed its standalone run with the narrow waiver. The issue was accepted without a fix.

## Use real mouse dragging when locator dragTo leaves order unchanged

```javascript
async page => {
  const toc = page.locator('.mstrmojo-TableOfContents');
  const row = name => toc.locator('.item.unit:visible').filter({
    has: page.locator('.txt').getByText(name, {exact: true}),
  });
  const source = await row('C3P3').boundingBox();
  const target = await row('C3P1').boundingBox();
  if (!source || !target) throw new Error('Drag endpoints are not visible');
  await page.mouse.move(source.x + source.width / 2, source.y + source.height / 2);
  await page.mouse.down();
  await page.mouse.move(source.x + source.width / 2 + 7, source.y + source.height / 2 - 7, {steps: 5});
  await page.mouse.move(target.x + target.width / 2, target.y + 2, {steps: 30});
  await page.mouse.up();
}
```

These are offsets derived from live element bounds, not fixed screen coordinates. Verify TOC order after settling; successful mouse events alone do not prove a move. For duplicate titles, scope both endpoints to their chapters. Dropping before a page inside an existing chapter is different from dropping between chapter containers, which can create a new chapter.

Evidence: baseline within-chapter reorder succeeded with this mouse fallback after `dragTo` was a no-op; chapter reorder also succeeded. Upgraded single-page and multi-page cross-chapter moves succeeded with the same gesture. If both standard drag and one mouse fallback fail, follow the linked drag-failure protocol; no DataTransfer injection or model manipulation.

## Cross-chapter Cmd selection preserves the view; landing order follows TOC order

```javascript
async page => {
  const toc = page.locator('.mstrmojo-TableOfContents');
  for (const name of ['C2P1', 'C1P2', 'C1P1']) {
    const row = toc.locator('.item.unit:visible').filter({
      has: page.locator('.txt').getByText(name, {exact: true}),
    });
    await row.locator('.txt').click({modifiers: ['Meta']});
  }
  return toc.locator('.item.unit.selected .txt').allTextContents();
}
```

Start from a known selection, not an arbitrary previous state: modifier clicks toggle membership. Meta was verified on macOS; verify Control on other platforms. Check selected classes before dragging an already-selected row. Clicking C2P1, C1P2, C1P1 then moving them landed C1P1, C1P2, C2P1 as one block, ordered by source chapter/page order rather than click order.

Within-chapter Shift selection was verified on the baseline. Its partial selection menu showed `Delete 2 Pages`; selecting every page showed `Delete Chapter "Chapter 1"`. Do not assume multi-selection exposes every single-page command. Upgraded Shift/checkbox variants remain to be certified.

Evidence: baseline selection run 2026-11-11 and upgraded multi-source move 2026-11-12. Baseline cross-chapter Cmd selection did not add the other chapter's page; upgraded selection did, without navigation or loading requests.

## Distinguish silent moves from displayed-page moves through observed requests

| Selection | Expected view and request evidence verified on upgraded build |
|---|---|
| TOC reorder within one chapter | Resolve-only `moveUnit`; require `setCurrentPanel` only if the **currently displayed page's** index changes. A hidden chapter's retained selection changing index does not count. |
| Displayed page excluded | View unchanged; one combined move request, resolveOnly=true, suppressData=true, style.params.treesToRender=0; response keys only stid |
| Displayed page included | View follows that page into the target chapter; one combined loading request returning definition and data, not resolve-only |
| All source pages moved | One replacement blank Page 1 remains in each emptied source; creation is included in the move request |

Observe UI-generated requests only. Never fetch endpoints to discover objects or verify state. Capture safe action fields, HTTP status, response size/key names and timestamps; never credentials, cookies, state-ID values, headers or raw bodies. Correlate request start with the operation and await response capture completion before slicing logs; asynchronous callbacks can otherwise attribute a preceding response to the next step. A small response by itself is insufficient proof of no loading. Observed stid-only responses were about 10 characters, not a fixed-size contract.

For hidden reorder, verify `setCurrentPanel` is absent, the active view stays put, and the intended page still opens when explicitly selected afterward. Clicking a chapter title alone is not proof that it restored the previously displayed page. Keep TOC reorder separate from canvas page-tab drag and between-chapter drops that create a chapter; those can load by design.

Evidence: BCDA-12220 WDIO cases 93/94/99 passed with no reselection request; cases 91/98 passed with reselection when the displayed index changed. Earlier upgraded moves verified the replacement blank page name in English only. Silent undo/redo used suppressData with treesToRender=2 in observed requests; do not require apply's treesToRender=0 for history requests.

## Sample loading modes in CI without losing chapter-state coverage

| Target chapter state | Fixture setup |
|---|---|
| Displayed | Open the target page and stay on it. |
| Loaded-hidden | Open the target chapter, then switch away. Do not left-click back before the tested action. |
| Never-opened | Use an on-demand mode and a fresh editor session; do not visit the target chapter before the action. Load-all cannot establish this state. |

Assign one fixed mode per selected CI case, rotating **load all chapters and pages**, **load chapters on demand**, and **load pages on demand** across the suite. Keep distinct drop positions or source combinations when they exercise different branches. Prefer the longer history case over a basic case only when it retains the same assertions; a case with a waived title check does not cover that title. Record the actual mode/state per result rather than claiming the full Cartesian matrix passed.

Evidence: BCDA-12220 WDIO CI selection and 2026-11-18 sampling run; eight sampled cases passed across the three modes, not a full CI run.

## Compare every history checkpoint; navigation also creates undo entries

```javascript
async page => {
  const button = page.locator('[data-feature-id="authoring-toolbar-undo"]');
  const classes = await button.getAttribute('class');
  if ((classes || '').split(' ').includes('disabled')) throw new Error('Undo history exhausted');
  await button.click();
  await page.waitForFunction(() => {
    const visible = element => element.getBoundingClientRect().height > 0;
    return ![...document.querySelectorAll('.mstrmojo-VIDND-mask')].some(visible)
      && ![...document.querySelectorAll('.mstrmojo-Editor')].some(element => visible(element) && /Loading Data/.test(element.innerText));
  });
}
```

Use the corresponding `authoring-toolbar-redo` control for redo. Avoid `networkidle` for this editor: background traffic can prevent it from settling. Wait for the header, loading masks and loading dialog, then the expected structure/view; a single quiet frame can precede a late loading update.

1. Capture initial chapter/page order and displayed chapter/page; start with empty undo history.
2. Verify each supported action with apply, undo, redo, final undo.
3. Apply move, duplicate, insert, delete, move without intermediate undo; save each expected state separately.
4. Undo five times, checking snapshots in reverse; redo five times, checking forward; undo five times to the baseline.
5. Repeat with multi-source selection and emptied sources, including a displayed page. Check removal/recreation of replacement blank pages.
6. Only after the exact history comparisons, open affected pages to check actual canvas markers/content and blank-page rendering. Navigation adds history: if a case intentionally switches away after an edit, undo the switch first, then the edit. A new edit after Undo clears the abandoned Redo branch; reissue the original operation if both branches need coverage.
7. Preserve unsaved fixtures: export evidence before recovery, discard/reopen, then independently compare original structure/view and disabled undo/redo. Do not Save merely to clean up.

Evidence: ordinary five-action chain passed all 15 history transitions. A minimal displayed-group move emptying its source also passed apply/undo/redo/undo. Canvas verification opened six affected pages; an attempted structural-cleanup assertion after those visits was corrected because navigation had added history.

## Check that deleting a target clears live and hidden source links

Open the source grid cell's context menu and first prove it contains the expected `Go to Page:` entry. Delete the linked target via the TOC, reopen the same cell menu, assert that the menu is visible and the entry is absent. Test once without navigating away from the displayed source and once with a loaded-hidden source that is reopened after deletion. For the chapter-delete variant, Undo the page deletion, verify the page is restored, then delete its chapter and repeat the menu check. Use exact TOC names: an arrow can be literal page-title text, not a sequence of clicks.

Evidence: BCDA-12220 WDIO cases 87-89 passed delete/restore and target-cleanup scenarios on 2026-11-18 using a classic grid's right-click menu; this did not certify long-press.

## Preserve product errors without converting an intermittent observation into a rule

Capture the visible dialog, expand Show Details, save a screenshot, and record the failing request plus actual/expected view and TOC. Consult known-product-gaps before classifying a defect. Do not continue clicking history controls through an error curtain.

Evidence: one complex multi-source/emptied-source mixed chain failed on its fifth redo with `(Invalid state ID.)`, HTTP 500, TOC moved but header still on the source chapter, and both history buttons disabled. An independent exact-chain rerun passed: 1/2 observations, root cause/regression attribution unconfirmed. Minimal group-move redo passed. This is not a permanent PRODUCT_GAP or a reason to skip redo coverage. Pre-upgrade Duplicate Page -> Undo separately produced `isManualMode`; do not conflate the two errors. Deep-link reload bundle 404/MIME warnings were captured separately, not attributed to the move without evidence.