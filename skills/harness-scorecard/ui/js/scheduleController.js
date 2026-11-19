// Schedule panel behaviour (T23b): the DOM and network side of render/schedulePanel.js. A control
// change enables Save while the row differs from its saved settings; Save posts the row through
// api.js (the server refuses it from anyone but this machine) and repaints the row from the new
// status. onSaved(row) lets the page keep its loaded copy current. It never starts a review run.
import { saveSchedule } from './api.js';
import { sameSettings, scheduleRowHtml, WEEKDAYS } from './render/schedulePanel.js';

const rowOf = (el) => el.closest('[data-schedule-row]');
const field = (row, name) => row.querySelector(`[data-schedule-field="${name}"]`);

const readRow = (row) => ({
  enabled: field(row, 'enabled').checked,
  days: WEEKDAYS.map(([d]) => d).filter((d) => row.querySelector(`[data-schedule-day="${d}"]`).checked),
  at: field(row, 'at').value,
});

const savedOf = (row) => JSON.parse(row.dataset.scheduleSaved);
const saveButton = (row) => row.querySelector('[data-schedule-save]');

const syncSave = (row) => {
  if (!row?.dataset.scheduleSaved || field(row, 'enabled').disabled) return;
  saveButton(row).disabled = sameSettings(readRow(row), savedOf(row));
  row.querySelector('.schedule-state').textContent = field(row, 'enabled').checked ? 'on' : 'off';
};

const showFailure = (row, text) => {
  const note = row.querySelector('[data-schedule-feedback]');
  note.textContent = `Could not save: ${text}`;
  note.className = 'schedule-feedback fail';
  saveButton(row).disabled = false;
};

const failureText = ({ status, body }) => `${body?.error ?? `HTTP ${status}`}${body?.errors?.length ? ` (${body.errors.join('; ')})` : ''}`;

const onSave = async (row, onSaved) => {
  const profile = row.dataset.scheduleRow;
  saveButton(row).disabled = true;
  try {
    const out = await saveSchedule({ profile, ...readRow(row) });
    if (out.status !== 200) { showFailure(row, failureText(out)); return; }
    row.outerHTML = scheduleRowHtml(out.body.status, { feedback: { ok: true, text: 'Saved.' } });
    onSaved(out.body.status);
  } catch (e) {
    showFailure(row, e.message);
  }
};

export const bindSchedule = ({ onSaved = () => {} } = {}) => {
  const sync = (e) => { if (e.target.closest('.schedule-controls')) syncSave(rowOf(e.target)); };
  document.body.addEventListener('change', sync);
  document.body.addEventListener('input', sync);
  document.body.addEventListener('click', (e) => {
    const button = e.target.closest('[data-schedule-save]');
    if (button && !button.disabled) onSave(rowOf(button), onSaved);
  });
};
