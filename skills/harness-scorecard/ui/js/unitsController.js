// "Show the N behind this" (SPEC-data-accuracy §4.5): the DOM and network side of the units dialog.
// A `data-units` click fetches /api/rows under the page's filters and opens #units-dialog. The
// dialog's four tables (and the By feature buttons that filter them all) keep their own state here, not in the page URL: their sort, filter, clear
// and page controls are handled on the dialog and stopped there, so main.js's page-table handlers
// never see them. Evidence buttons bubble on to the evidence controller, whose dialog opens on top.
// Closing (Esc, Close or the backdrop) returns focus to the link that opened the dialog.
import { fetchRows, postNote } from './api.js';
import { onBackdrop } from './dialogs.js';
import { metricText, nextUnitsTables, noteForm, unitsDialog, unitsStatus } from './render/unitsPanel.js';

const EMPTY_TABLES = Object.freeze({ filters: {}, sorts: {}, pages: {} });
const dialogEl = () => document.getElementById('units-dialog');
const sel = (value) => CSS.escape(value);

// The one mutable reference, owned here: { metricId, meta, rows, status, tables, opener, filter } or null.
let shown = null;

// focus: selectors tried in order; the first match gets focus, else the Close button.
const paint = (focus = []) => {
  const dialog = dialogEl();
  dialog.innerHTML = shown.rows ? unitsDialog(shown.meta, shown.rows, shown.tables) : unitsStatus(shown.meta, shown.status);
  const target = [...focus, '[data-units-close]'].map((s) => dialog.querySelector(s)).find(Boolean);
  target?.focus();
};

// A link with data-units-for (a Feature delivery Defects cell) asks for that one feature's units.
const scopeOf = (link, filterOf) => {
  const feature = link.dataset.unitsFor;
  const meta = metricText(link.dataset.units);
  if (!feature) return { meta, filter: filterOf() };
  return { meta: { ...meta, title: `${meta.title} · ${feature}` }, filter: { ...filterOf(), feature } };
};

const openUnits = async (link, filterOf) => {
  const metricId = link.dataset.units;
  const request = { metricId, ...scopeOf(link, filterOf), rows: null, status: 'Loading…', tables: EMPTY_TABLES, opener: link };
  shown = request;
  paint();
  if (!dialogEl().open) dialogEl().showModal();
  dialogEl().querySelector('[data-units-close]')?.focus();
  try {
    const rows = await fetchRows(metricId, request.filter);
    if (shown !== request) return; // another rate was opened meanwhile
    shown = { ...request, rows };
  } catch (e) {
    if (shown !== request) return;
    shown = { ...request, status: `Could not load the units: ${e.message}` };
  }
  paint();
};

// A table control inside the dialog → { action, focus } (focus: where to put it after the repaint).
const pageAction = (b) => {
  const table = `[data-page-table="${sel(b.dataset.pageTable)}"]`;
  return {
    action: { type: 'page', table: b.dataset.pageTable, page: Number(b.dataset.page) },
    focus: [`${table}[data-page-dir="${sel(b.dataset.pageDir)}"]:not([disabled])`, `${table}:not([disabled])`],
  };
};
const sortAction = (b) => ({
  action: { type: 'sort', table: b.dataset.sortTable, column: b.dataset.sortColumn },
  focus: [`[data-sort-table="${sel(b.dataset.sortTable)}"][data-sort-column="${sel(b.dataset.sortColumn)}"]`],
});
const clearAction = (b) => ({
  action: { type: 'clear', table: b.dataset.clearTable }, focus: [`[data-clear-table="${sel(b.dataset.clearTable)}"]`],
});

// The By feature table: a feature filters every group to it; "All features" clears that.
const featureAction = (b) => {
  const value = b.dataset.unitsFeature ?? '';
  return { action: { type: 'feature', value }, focus: value ? [`[data-units-feature="${sel(value)}"]`] : ['[data-units-feature]'] };
};

const tableAction = (target) => {
  const feature = target.closest('[data-units-feature], [data-units-feature-all]');
  if (feature) return featureAction(feature);
  const page = target.closest('[data-page-table]');
  if (page) return pageAction(page);
  const sort = target.closest('[data-sort-table]');
  if (sort) return sortAction(sort);
  const clear = target.closest('[data-clear-table]');
  return clear ? clearAction(clear) : null;
};

const applyAction = (e, { action, focus }) => {
  e.stopPropagation();
  if (!shown?.rows) return;
  shown = { ...shown, tables: nextUnitsTables(shown.tables, action) };
  paint(focus);
};

// Notes (SPEC-unit-details §2.1): Note opens one form under its row, Save posts it and reloads the
// rows (the table state is kept), Cancel removes the form. A refused save keeps the form and says why.
const openNoteForm = (button) => {
  const cell = button.closest('td');
  if (cell.querySelector('[data-note-form]')) return;
  button.insertAdjacentHTML('afterend', noteForm(button.dataset.noteRow, button.dataset.noteDetail ?? ''));
  cell.querySelector('[data-note-form] textarea')?.focus();
};

const saveNote = async (form) => {
  const status = form.querySelector('[data-note-status]');
  const save = form.querySelector('[data-note-save]');
  const text = form.querySelector('textarea').value.trim();
  if (save.disabled) return;
  if (!text) { status.textContent = 'Write a note first.'; return; }
  status.textContent = 'Saving…';
  save.disabled = true;
  const request = shown;
  const args = [form.dataset.noteForm, text, ...(form.dataset.noteDetail ? [form.dataset.noteDetail] : [])];
  const result = await postNote(...args).catch((e) => ({ status: 0, body: { error: e.message } }));
  if (result.status !== 200) { save.disabled = false; status.textContent = `Not saved: ${result.body?.error ?? result.status}`; return; }
  const rows = await fetchRows(request.metricId, request.filter).catch(() => null);
  // Same panel still open: keep its table state (a sort or filter changed meanwhile) and show the note.
  const samePanel = shown && shown.metricId === request.metricId && shown.opener === request.opener;
  if (!samePanel || !rows) { status.textContent = 'Saved. Reopen the panel to see it.'; return; }
  shown = { ...shown, rows };
  paint();
};

const noteAction = (e) => {
  const open = e.target.closest('[data-note-row]');
  if (open) { openNoteForm(open); return true; }
  const form = e.target.closest('[data-note-form]');
  if (form && e.target.closest('[data-note-save]')) { saveNote(form); return true; }
  if (form && e.target.closest('[data-note-cancel]')) { form.remove(); return true; }
  return false;
};

const onDialogClick = (e) => {
  const dialog = dialogEl();
  if (onBackdrop(dialog, e) || e.target.closest('[data-units-close]')) { dialog.close(); return; }
  if (noteAction(e)) return;
  const found = tableAction(e.target);
  if (found) applyAction(e, found);
};

const onDialogChange = (e) => {
  const select = e.target.closest('select[data-table]');
  if (!select) return;
  const { table, column } = select.dataset;
  applyAction(e, { action: { type: 'filter', table, column, value: select.value }, focus: [`select[data-table="${sel(table)}"][data-column="${sel(column)}"]`] });
};

// The opener may have been re-rendered while the dialog was open: fall back to the same metric's link.
const returnFocus = () => {
  if (!shown) return;
  const { opener, metricId } = shown;
  (opener.isConnected ? opener : document.querySelector(`[data-units="${sel(metricId)}"]`))?.focus();
};

// filterOf() → the page's current filter (from, to and the dimension filters).
export const bindUnits = (filterOf) => {
  const dialog = dialogEl();
  document.body.addEventListener('click', (e) => {
    const link = e.target.closest('[data-units]');
    if (link) openUnits(link, filterOf);
  });
  dialog.addEventListener('click', onDialogClick);
  dialog.addEventListener('change', onDialogChange);
  dialog.addEventListener('close', returnFocus);
};
