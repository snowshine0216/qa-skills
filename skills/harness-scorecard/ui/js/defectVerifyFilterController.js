// Defect verify table filters (behaviour). A click on a verdict chip ([data-dv-verdict]) toggles it; a change of
// From / To ([data-dv-date]) sets the day range; Clear resets both. Each .dv-section filters its own table: the
// defect <tbody> rows hide, the Batch overhead row hides while any filter is on, the chip counts follow the dates.
// State lives in the DOM (aria-pressed, the inputs), so a repaint starts unfiltered. Pure logic: fnDefectVerifyFilter.js.
import { countByVerdict, matchesDefect, statusText } from './render/fnDefectVerifyFilter.js';

const all = (root, sel) => [...root.querySelectorAll(sel)];
const dateOf = (section, name) => section.querySelector(`input[data-dv-date="${name}"]`)?.value ?? '';

const filterOf = (section) => ({
  verdicts: all(section, '[data-dv-verdict][aria-pressed="true"]').map((b) => b.dataset.dvVerdict),
  from: dateOf(section, 'from'), to: dateOf(section, 'to'),
});

const defectBodies = (section) => all(section, 'table.dv-table > tbody.dv-defect:not(.dv-batch)');
const rowOf = (body) => ({ verdict: body.dataset.verdict, date: body.dataset.date });
const isFiltered = (f) => Boolean(f.verdicts.length || f.from || f.to);

const paintCounts = (section, bodies, f) => {
  const counts = countByVerdict(bodies.map(rowOf).filter((r) => matchesDefect(r, { from: f.from, to: f.to })));
  all(section, '[data-dv-verdict] b').forEach((b) => { b.textContent = String(counts[b.closest('[data-dv-verdict]').dataset.dvVerdict] ?? 0); });
};

const apply = (section) => {
  const f = filterOf(section);
  const bodies = defectBodies(section);
  const shown = bodies.filter((b) => { b.hidden = !matchesDefect(rowOf(b), f); return !b.hidden; }).length;
  all(section, 'table.dv-table > tbody.dv-batch').forEach((b) => { b.hidden = isFiltered(f); });
  paintCounts(section, bodies, f);
  const status = section.querySelector('[data-dv-status]');
  if (status) status.textContent = statusText(shown, bodies.length, isFiltered(f));
  const empty = section.querySelector('[data-dv-empty]');
  if (empty) empty.hidden = shown > 0;
};

const clear = (section) => {
  all(section, '[data-dv-verdict]').forEach((b) => b.setAttribute('aria-pressed', 'false'));
  all(section, 'input[data-dv-date]').forEach((i) => { i.value = ''; });
};

const onClick = (e) => {
  const chip = e.target.closest('[data-dv-verdict]');
  const reset = e.target.closest('[data-dv-clear]');
  const section = (chip ?? reset)?.closest('.dv-section');
  if (!section) return;
  if (chip) chip.setAttribute('aria-pressed', String(chip.getAttribute('aria-pressed') !== 'true'));
  if (reset) clear(section);
  apply(section);
};

const onChange = (e) => {
  const section = e.target.closest('input[data-dv-date]')?.closest('.dv-section');
  if (section) apply(section);
};

export const bindDefectVerifyFilter = (root = document.body) => {
  root.addEventListener('click', onClick);
  root.addEventListener('change', onChange);
};
