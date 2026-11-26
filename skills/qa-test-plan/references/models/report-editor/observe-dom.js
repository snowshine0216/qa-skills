// What the report editor shows, read from the DOM, for trace validation (formal-observed/v1, S2 spike).
// observeReportEditor(document, location[, isVisible]) returns the obs fields it could read, with real object
// names (model/observe.json maps them to model units). A field it cannot read is left out, never guessed.
// Self-contained on purpose: no imports and no outer names, so the same function runs inside a Bombadil
// extract((s) => observeReportEditor(s.document, s.window.location)) and in Playwright, as
// page.evaluate(`(${observeReportEditor})(document, location)`). It only reads the DOM.
//
// Selectors and where they come from (docs/plans/2026-11-24-formal-coverage-scorecard/r6-pbt/spec.ts, the R6
// Bombadil spec, used in a 10-minute run on 2026-11-25):
//   grid  chips .object-card-item-unit inside the shown .template-editor-content-{pageby,rows,columns,metrics}
//         zones (spec.ts goneBackIn chips()). "Metric Names" is a chip like the others.
//   ro    the options of [role=listbox][aria-label^="Press Enter to browse"] outside any [role=tabpanel]
//         (spec.ts reportObjects()); skipped while .reportObjectsContainer's search input has text or its
//         .search-type control is not "All" (a filtered list hides objects; spec.ts able-to-fail pass).
//   screen "author" on an /edit URL (every R6 state); nothing on the login page (/auth/).
// UNVERIFIED (no run has checked them against the product; treat their values as leads):
//   TODO(retrieval): "Resume Data Retrieval" is the accessible name R6 clicks recorded; "Pause Data Retrieval"
//         is a guess. Neither shown: retrieval left out.
//   TODO(undo): [data-feature-id=report-authoring-toolbar-undo] (spec.ts notRendered) enabled unless its class
//         says disabled or aria-disabled="true" (spec.ts's reset rule); not checked against a real disabled Undo.
//   TODO(ask): a shown [role=dialog] whose text asks "Do you want to save" (the base model's S19 wording); the
//         dialog markup is a guess.
//   TODO(consume): [data-feature-id=navbar-authoring-enter] (spec.ts notRendered) on a non-/edit URL; that this
//         marker means consumption is a guess.
//   TODO(ro): a long Report Objects list may be virtualized (only rendered rows in the DOM); not checked.
export function observeReportEditor(document, location, isVisible = el => el.getClientRects().length > 0) {
  const all = selector => Array.from(document.querySelectorAll(selector));
  const shown = selector => all(selector).filter(el => isVisible(el));
  const text = el => (el.textContent || '').trim();
  const sorted = list => [...list].sort();
  const path = location.pathname || '';
  if (path.includes('/auth/')) return {};

  const zones = shown(['pageby', 'rows', 'columns', 'metrics'].map(z => `.template-editor-content-${z}`).join(', '));
  const grid = zones.length > 0 ? sorted(zones.flatMap(z => Array.from(z.querySelectorAll('.object-card-item-unit')).map(text))) : null;

  const box = document.querySelector('.reportObjectsContainer');
  const query = (box && box.querySelector('input') && box.querySelector('input').value) || '';
  const type = box && box.querySelector('.search-type') ? text(box.querySelector('.search-type')) : 'All';
  const list = all('[role=listbox][aria-label^="Press Enter to browse"]').find(l => !l.closest('[role=tabpanel]'));
  const ro = list && query === '' && type === 'All' ? sorted(Array.from(list.querySelectorAll('[role=option]')).map(text)) : null;

  const named = name => shown('button, [role=button]').some(el => (el.getAttribute('aria-label') || text(el)) === name);
  const retrieval = named('Resume Data Retrieval') ? 'paused' : named('Pause Data Retrieval') ? 'live' : null;
  const undoEl = document.querySelector('[data-feature-id=report-authoring-toolbar-undo]');
  const undo = undoEl ? !/disabled/.test(undoEl.className) && undoEl.getAttribute('aria-disabled') !== 'true' : null;

  const asking = shown('[role=dialog], [role=alertdialog]').some(el => /do you want to save/i.test(text(el)));
  const consuming = !path.endsWith('/edit') && shown('[data-feature-id=navbar-authoring-enter]').length > 0;
  const screen = asking ? 'ask' : path.endsWith('/edit') ? 'author' : consuming ? 'consume' : null;

  const fields = { screen, retrieval, grid, ro, undo };
  return Object.fromEntries(Object.entries(fields).filter(([, value]) => value !== null));
}
