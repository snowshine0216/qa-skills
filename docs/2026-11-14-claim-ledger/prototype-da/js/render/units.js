// "Show the N behind this" (spec §4.5): every unit of a rate, grouped, each with its reason. Pure HTML.
import { chip, esc, jiraLink } from '../format.js';
import { pagedTable } from './pagedTable.js';

const GROUPS = [
  { id: 'hits', label: 'Counted as a hit', tone: 'ok' },
  { id: 'misses', label: 'Counted as a miss', tone: 'fail' },
  { id: 'pending', label: 'Pending', tone: 'pending' },
  { id: 'leftOut', label: 'Left out', tone: 'block' },
];

const answersTitle = (u) => (u.answers ?? []).map((a) => `${a.field} → ${a.to}${a.reason ? ` (“${a.reason}”)` : ''}`).join('\n');

const tags = (u) => [
  u.corrected ? `<span class="stage-tag" title="${esc(answersTitle(u))}">corrected</span>` : '',
  !u.corrected && u.answers?.length ? `<span class="note" title="${esc(answersTitle(u))}">answer on file, changes nothing</span>` : '',
].join(' ');

const evidenceButton = (key) => `<button type="button" class="ghost-button small" data-evidence="${esc(key)}">Evidence</button>`;

const defectRow = (u) => `<tr>
    <th scope="row">${jiraLink(u.key)}</th>
    <td class="proto-summary" title="${esc(u.title)}">${esc(u.title)}</td>
    <td class="mono">${esc(u.feature)}</td>
    <td>${esc(u.reason)} ${tags(u)}</td>
    <td>${evidenceButton(u.key)}</td>
  </tr>`;

const findingRow = (u) => `<tr>
    <th scope="row" class="mono">${esc(u.run)} · ${esc(u.issue)}</th>
    <td class="proto-summary" title="${esc(u.title)}">${esc(u.title)}</td>
    <td>${esc(u.kind)}</td>
    <td>${u.jiraKey ? `${jiraLink(u.jiraKey)} <span class="note">from the ${esc(u.keySource)}</span> · ${esc(u.verdict ?? 'unknown')}` : `<span class="note">${u.candidates.length ? `no key · a match card offers ${u.candidates.length} candidate${u.candidates.length > 1 ? 's' : ''}` : 'no key · a real / not-real card'}</span>`}</td>
    <td>${evidenceButton(u.id)}</td>
  </tr>`;

const DEFECT_COLS = [{ label: 'Defect' }, { label: 'Summary', cls: 'proto-summary' }, { label: 'Feature' }, { label: 'Why' }, { label: '' }];
const FINDING_COLS = [{ label: 'Run · issue' }, { label: 'Title', cls: 'proto-summary' }, { label: 'Kind' }, { label: 'Verdict' }, { label: '' }];

const group = (metric, g, units, pages) => {
  const list = units[g.id] ?? [];
  if (!list.length && g.id === 'leftOut') return '';
  const id = `${metric.id}-${g.id}`;
  return `<section class="units-group">
      <h3>${chip(String(list.length), g.tone)} ${esc(g.label)}</h3>
      ${pagedTable({ id, columns: metric.kind === 'finding' ? FINDING_COLS : DEFECT_COLS, rows: list, page: pages[id] ?? 1,
        rowHtml: metric.kind === 'finding' ? findingRow : defectRow, empty: 'None.' })}
    </section>`;
};

export const unitsDialog = (metric, units, pages) => `<header class="dialog-head">
    <div><p class="eyebrow">The units behind this number</p><h2 id="units-title">${esc(metric.label)}</h2>
      <p class="note">${esc(metric.formula)}</p></div>
    <button type="button" class="ghost-button" data-close>Close</button>
  </header>
  ${GROUPS.map((g) => group(metric, g, units, pages)).join('')}`;
