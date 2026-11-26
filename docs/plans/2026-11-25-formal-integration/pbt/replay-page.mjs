// In-page functions for the replay (replay-session.mjs passes them to page.evaluate / addInitScript, so each is
// self-contained). Selectors are the spec's (page.ts, safety.ts, oracles.ts); their status is the same there.

// Init script: records every "x" press (chip name, and with its time in xAt), Remove All press and title-bar Close
// press (time), capture phase, like tracker.ts and ask.ts. The timed lists (xAt, close) are kept in sessionStorage
// too, so a Close that loads a new page (the Library home) is still known on the next page.
export function installRecorder() {
  const KEY = '__replayRecTimes';
  let kept = { xAt: [], close: [] };
  try { kept = { ...kept, ...JSON.parse(sessionStorage.getItem(KEY) || '{}') }; } catch { /* first page */ }
  const rec = { x: [], xAt: kept.xAt, removeAll: 0, close: kept.close };
  const keep = () => { try { sessionStorage.setItem(KEY, JSON.stringify({ xAt: rec.xAt, close: rec.close })); } catch { /* storage off */ } };
  Object.defineProperty(window, '__replayRec', { value: rec, configurable: true });
  document.addEventListener('click', (ev) => {
    const el = ev.target;
    if (!el || !el.closest) return;
    const x = el.closest('.object-card-item-unit .clear-icon');
    if (x) {
      const chip = x.closest('.object-card-item-unit');
      const name = ((chip && chip.textContent) || '').trim();
      if (name === 'Metric Names') {
        const zone = Array.from(document.querySelectorAll('.template-editor-content-metrics .object-card-item-unit'));
        zone.forEach((c) => rec.x.push((c.textContent || '').trim()));
      }
      rec.x.push(name);
      rec.xAt.push({ name, at: Date.now() });
      keep();
      return;
    }
    const b = el.closest('[role=button], button');
    if (b && (b.getAttribute('aria-label') || '').trim() === 'Close' && b.getBoundingClientRect().top < 45) { rec.close.push(Date.now()); keep(); }
    const text = [el, el.parentElement].map((n) => ((n && n.innerText) || '').trim()).find((t) => /^(remove all|clear all)$/i.test(t));
    if (text) rec.removeAll += 1;
  }, true);
}

// Everything the oracles read, in one pass.
export function readPage() {
  const shown = (sel) => Array.from(document.querySelectorAll(sel)).filter((n) => n.offsetParent !== null);
  const text = (e) => ((e && e.textContent) || '').trim();
  const zones = ['pageby', 'rows', 'columns', 'metrics'];
  const chipsIn = (z) => Array.from(document.querySelectorAll('.template-editor-content-' + z))
    .filter((n) => n.offsetHeight > 0).flatMap((n) => Array.from(n.querySelectorAll('.object-card-item-unit')).map(text));
  const chips = zones.flatMap(chipsIn);
  const box = document.querySelector('.reportObjectsContainer');
  const query = (box && box.querySelector('input') && box.querySelector('input').value) || '';
  const filtered = query !== '' || (text(box && box.querySelector('.search-type')) || 'All') !== 'All';
  const list = Array.from(document.querySelectorAll('[role=listbox][aria-label^="Press Enter to browse"]')).find((l) => !l.closest('[role=tabpanel]'));
  const ro = list && !filtered ? Array.from(list.querySelectorAll('[role=option]')).map(text) : null;
  const named = (name) => shown('[role=button], button').find((e) => (e.getAttribute('aria-label') || e.getAttribute('title') || '').trim() === name);
  const undo = document.querySelector('[data-feature-id=report-authoring-toolbar-undo]') || named('Undo');
  const undoEnabled = undo ? !/disabled/.test(String(undo.getAttribute('class'))) && undo.getAttribute('aria-disabled') !== 'true' : null;
  const dialogs = shown('[role=dialog], [role=alertdialog], .ant-modal, .mstrd-ErrorBox, .mstrd-ErrorDialog')
    .map((n) => n.innerText || '').filter((t) => /(error|failed|exception|iServerCode|-21\d{8})/i.test(t)).map((t) => t.slice(0, 300));
  const spinning = shown('.ant-spin-spinning, [aria-busy=true], [class*=spinner i]:not([class*=nested i]):not(.icon-spinner), .mstrd-LoadingIcon').length > 0;
  const headers = shown('.ag-header-cell-text, [role=columnheader]').map(text).filter(Boolean);
  const paused = !!named('Resume Data Retrieval');
  const stale = paused || spinning || !headers.length ? [] : ['rows', 'columns', 'metrics'].flatMap(chipsIn)
    .filter((n) => n !== 'Metric Names' && !headers.some((h) => h === n || h.startsWith(n + ' '))).map((n) => 'no header for chip ' + n);
  const toolbar = !!document.querySelector('[data-feature-id=report-authoring-toolbar-undo]');
  const panels = chips.length > 0 || shown('.reportObjectsContainer, .objectBrowserContainer').length > 0;
  const rec = window.__replayRec || { x: [], xAt: [], removeAll: 0, close: [] };
  // The save question (pbt/page.ts saveQuestions): a position:fixed mstrmojo modal, so judged by its box.
  const saveQuestion = Array.from(document.querySelectorAll('.mstrmojo-ConfirmSave-Editor, [role=dialog], .ant-modal'))
    .some((n) => { const r = n.getBoundingClientRect(); return r.width > 0 && r.height > 0 && /do you want to save/i.test(n.innerText || ''); });
  return {
    t: Date.now(), url: location.href, chips, saveQuestion, rec: { xAt: rec.xAt.slice(), close: rec.close.slice() }, ro, undoEnabled, dialogs, spinning, staleGrid: stale,
    gridNotInReport: ro ? chips.filter((n) => n !== 'Metric Names' && !ro.includes(n)) : [],
    panelsGone: toolbar && !spinning && !panels, xClicked: rec.x.slice(), removeAllClicked: rec.removeAll,
  };
}

// The element on top at a point, as a Bombadil-style fingerprint, plus its label for the safety rule.
export function elementAt(p) {
  const e = document.elementFromPoint(p.x, p.y);
  if (!e) return null;
  const t = (e.textContent || '').trim();
  const fp = {
    tag: e.tagName.toLowerCase(), id: e.id || null, role: e.getAttribute('role'), testId: e.getAttribute('data-testid'),
    accessibleName: (e.getAttribute('aria-label') || e.getAttribute('title') || '').trim() || null, textContent: t && t.length <= 60 ? t : null,
  };
  const near = e.closest('button, [role=button], [role=menuitem], a, li') || e;
  const label = [near.innerText || '', near.getAttribute('aria-label') || '', near.getAttribute('title') || ''].join(' ').trim().slice(0, 200);
  const x = e.closest('.object-card-item-unit .clear-icon');
  const xOf = x ? ((x.closest('.object-card-item-unit').textContent) || '').trim() : null;
  return { fp, label, xOf };
}

// Centre of the named chip, or of its "x" when `x` is set (null when not laid out).
export function chipPoint({ name, x }) {
  const chip = Array.from(document.querySelectorAll('.object-card-item-unit')).find((c) => (c.textContent || '').trim() === name);
  const el = chip && (x ? chip.querySelector('.clear-icon') : chip);
  if (!el) return null;
  const r = el.getBoundingClientRect();
  return r.width > 0 && r.height > 0 ? { x: r.left + r.width / 2, y: r.top + r.height / 2 } : null;
}

// Centre of a shown button by accessible name (the spec's JUSTIFIED Undo, Redo, Pause / Resume Data Retrieval).
export function buttonPoint(name) {
  const b = Array.from(document.querySelectorAll('[role=button], button')).filter((n) => n.offsetParent !== null)
    .find((n) => (n.getAttribute('aria-label') || n.getAttribute('title') || (n.innerText || '')).trim() === name);
  if (!b) return null;
  const r = b.getBoundingClientRect();
  return { x: r.left + r.width / 2, y: r.top + r.height / 2 };
}

// Centre of the OK button of a shown error dialog (the D6 error selectors), or null.
export function errorOkPoint() {
  const dialogs = Array.from(document.querySelectorAll('[role=dialog], [role=alertdialog], .ant-modal, .mstrd-ErrorBox, .mstrd-ErrorDialog'))
    .filter((n) => n.offsetParent !== null && /(error|failed|exception)/i.test(n.innerText || ''));
  const ok = dialogs.flatMap((d) => Array.from(d.querySelectorAll('button, [role=button]'))).find((b) => /^ok$/i.test((b.innerText || '').trim()));
  if (!ok) return null;
  const r = ok.getBoundingClientRect();
  return { x: r.left + r.width / 2, y: r.top + r.height / 2 };
}
