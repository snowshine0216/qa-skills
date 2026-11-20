// The Schedule panel on the Automation review tab (SPEC-scheduler "Owner change 2026-11-19"): one
// row per automation-review profile with an on/off switch, weekday boxes, a time, the next run, the
// last result and the trigger with its last fire (SPEC-scheduler F2: the Grok bot fires scheduled.sh hourly). Pure HTML from GET /api/schedule rows; scheduleController.js
// reads the controls, enables Save and posts a change. Saving never starts a review run.
import { esc } from '../format.js';

export const WEEKDAYS = Object.freeze([
  ['mon', 'Mon', 'Monday'], ['tue', 'Tue', 'Tuesday'], ['wed', 'Wed', 'Wednesday'], ['thu', 'Thu', 'Thursday'],
  ['fri', 'Fri', 'Friday'], ['sat', 'Sat', 'Saturday'], ['sun', 'Sun', 'Sunday'],
]);

const READ_ONLY_NOTE = 'Read-only view: schedule changes are taken only on the machine that runs the scorecard.';

const slotText = (iso, timeZone) => new Intl.DateTimeFormat('en-GB', {
  timeZone, weekday: 'short', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit', hourCycle: 'h23',
}).format(new Date(iso));

export const nextRunText = (row) => {
  if (!row.settings.enabled) return 'Off · no run scheduled';
  return row.nextSlot ? `${slotText(row.nextSlot, row.timeZone)} (${row.timeZone})` : '—';
};

export const lastResultText = (lines, timeZone) => {
  const last = lines.at(-1);
  if (!last) return 'no runs yet';
  return `${last.state}${last.reason ? ` (${last.reason})` : ''} · ${slotText(last.slot, timeZone)}`;
};

const sorted = (days) => WEEKDAYS.map(([d]) => d).filter((d) => days.includes(d));
export const sameSettings = (a, b) => a.enabled === b.enabled && a.at === b.at && sorted(a.days).join() === sorted(b.days).join();

/** schedule { rows, readOnly } with `row` in place of its profile's row (a new object). */
export const withScheduleRow = (schedule, row) => ({ ...schedule, rows: schedule.rows.map((r) => (r.profile === row.profile ? row : r)) });

const off = (readOnly) => (readOnly ? ' disabled' : '');
const on = (value) => (value ? ' checked' : '');

const toggle = (row, readOnly) => {
  const id = `sched-${row.profile}-enabled`;
  return `<div class="schedule-toggle">
      <input type="checkbox" role="switch" id="${esc(id)}" data-schedule-field="enabled"${on(row.settings.enabled)}${off(readOnly)}>
      <label for="${esc(id)}">Scheduled runs <span class="schedule-state" aria-hidden="true">${row.settings.enabled ? 'on' : 'off'}</span></label>
    </div>`;
};

const dayBox = (row, readOnly) => ([day, short, long]) => `<label class="schedule-day">
      <input type="checkbox" data-schedule-day="${day}" aria-label="${long}"${on(row.settings.days.includes(day))}${off(readOnly)}><span aria-hidden="true">${short}</span></label>`;

const days = (row, readOnly) => `<fieldset class="schedule-days"><legend>Weekdays</legend>
      <div class="schedule-day-list">${WEEKDAYS.map(dayBox(row, readOnly)).join('')}</div></fieldset>`;

const time = (row, readOnly) => {
  const id = `sched-${row.profile}-at`;
  return `<div class="schedule-time"><label for="${esc(id)}">Time</label>
      <input type="time" id="${esc(id)}" data-schedule-field="at" value="${esc(row.settings.at)}" step="60" required${off(readOnly)}>
      <span class="note">${esc(row.timeZone)}</span></div>`;
};

const TRIGGER_NAMES = Object.freeze({ 'grok-bot': 'Grok bot', terminal: 'terminal' });

export const triggerText = (row) => {
  const name = TRIGGER_NAMES[row.trigger] ?? row.trigger ?? 'Grok bot';
  const fire = row.lastFire;
  if (!fire) return `${name} — no fire yet`;
  return `${name} — last fire ${slotText(fire.at, row.timeZone)} (${fire.reason ?? fire.state})`;
};

const facts = (row) => `<dl class="schedule-facts">
      <div><dt>Next run</dt><dd>${esc(nextRunText(row))}</dd></div>
      <div><dt>Last result</dt><dd>${esc(lastResultText(row.lastLines, row.timeZone))}</dd></div>
      <div><dt>Trigger</dt><dd>${esc(triggerText(row))}${row.scheduledShPresent ? '' : '<br><span class="note">scheduled.sh is missing: the Grok bot fires but cannot run a review until it exists.</span>'}</dd></div>
    </dl>`;

const feedbackHtml = (profile, feedback) => {
  const cls = feedback ? ` ${feedback.ok ? 'ok' : 'fail'}` : '';
  return `<p class="schedule-feedback${cls}" role="status" aria-live="polite" data-schedule-feedback="${esc(profile)}">${esc(feedback?.text ?? '')}</p>`;
};

const errorRow = (row) => `<li class="schedule-row" data-schedule-row="${esc(row.profile)}">
    <h3>${esc(row.profile)}</h3>
    <p class="schedule-feedback fail">Could not read the schedule: ${esc(row.error)}${row.errors?.length ? ` <span class="note">${esc(row.errors.join('; '))}</span>` : ''}</p></li>`;

// options: { readOnly, feedback: { ok, text } | null }
export const scheduleRowHtml = (row, { readOnly = false, feedback = null } = {}) => {
  if (row.error) return errorRow(row);
  return `<li class="schedule-row" data-schedule-row="${esc(row.profile)}" data-schedule-saved="${esc(JSON.stringify(row.settings))}">
    <h3 id="sched-${esc(row.profile)}-title">${esc(row.profile)}</h3>
    <div class="schedule-controls" role="group" aria-labelledby="sched-${esc(row.profile)}-title">${toggle(row, readOnly)}${days(row, readOnly)}${time(row, readOnly)}</div>
    ${facts(row)}
    <div class="schedule-actions"><button type="button" class="ghost-button schedule-save" data-schedule-save="${esc(row.profile)}" disabled>Save</button>
      ${feedbackHtml(row.profile, feedback)}</div>
  </li>`;
};

// schedule: { rows, readOnly } | { error } (GET /api/schedule could not be read).
export const scheduleSection = (schedule) => `
  <section class="section schedule" aria-labelledby="h-schedule">
    <div class="section-head"><h2 id="h-schedule">Schedule</h2>
      <p>Each profile runs on the checked weekdays at its time (default Mon / Wed / Fri). Saving changes the schedule only; it never starts a review.</p></div>
    ${schedule.error ? `<p class="schedule-feedback fail">Could not load the schedule: ${esc(schedule.error)}</p>` : `
    ${schedule.readOnly ? `<p class="note" role="note">${READ_ONLY_NOTE}</p>` : ''}
    <ul class="schedule-list">${schedule.rows.map((r) => scheduleRowHtml(r, { readOnly: schedule.readOnly })).join('')}</ul>`}
  </section>`;
