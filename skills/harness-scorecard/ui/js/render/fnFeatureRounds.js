// New feature test → Cost by feature → round (SPEC-plan-run-metrics M5 UI). Pure HTML from the /api/functions
// featureRounds block: one row per feature, sortable by USD (the generic data-sort buttons; main.js owns the
// state), the no-feature row last. Choosing a row (its radio) expands it into the round bars
// (fnFeatureRoundsBars.js); featureRounds.css shows the chosen row and measure, no script. Unknown reads
// "not recorded", never 0; a partly priced USD reads "$X+ (k of n priced)". A table fallback lists every round's steps.
import { esc, usd, whole } from '../format.js';
import { NOT_RECORDED, figure, isNum, legend, minutes } from './formalSvg.js';
import { MEASURES, measureBlocks, secs, timeBlock } from './fnFeatureRoundsBars.js';
import { featureLabel, roundStepTable } from './fnFeatureRoundsTable.js';
import { ariaSort, sortRows } from './tableSort.js';

const TABLE_ID = 'feature-rounds';
const ARROW = { ascending: ' ▲', descending: ' ▼', none: '' };
const shown = (v, fmt) => (isNum(v) ? esc(fmt(v)) : `<span class="note">${NOT_RECORDED}</span>`);
const gate = (s) => minutes(s * 1000);

// [key, header, totals field or null, format]; a field means the column sorts by it.
const COLUMNS = [
  ['key', 'Feature', null], ['folders', 'Folders', null], ['usd', 'USD', 'usd', usd], ['planUsd', 'Plan USD', 'planUsd', usd],
  ['runUsd', 'Run USD', 'runUsd', usd], ['exploreUsd', 'Explore USD', 'exploreUsd', usd], ['tlaUsd', 'TLA+ USD', 'tlaUsd', usd], ['pbtUsd', 'PBT USD', 'pbtUsd', usd],
  ['aiSeconds', 'AI time', null, secs], ['machineSeconds', 'Machine time', null, secs], ['ownerMinutes', 'Owner minutes', null, (m) => `${whole(m)} min`],
  ['planGateSeconds', 'Plan gate', null, gate], ['runGateSeconds', 'Run gate', null, gate], ['priced', 'Priced', null],
];
const SORTABLE = new Set(COLUMNS.filter((c) => c[2]).map((c) => c[0]));

const headCell = (sort) => ([key, label]) => {
  if (!SORTABLE.has(key)) return `<th scope="col">${esc(label)}</th>`;
  const state = ariaSort(sort, key);
  return `<th scope="col" class="num" aria-sort="${state}"><button type="button" class="sort-button" data-sort-table="${TABLE_ID}" data-sort-column="${key}">${esc(label)}${ARROW[state]}</button></th>`;
};

// A USD total with some rounds unpriced reads "$X+ (k of n priced)": X is the priced rounds' USD (pricedUsd, the API's
// lower bound). All priced reads "$X"; none priced reads "not recorded". Step-derived columns keep the strict rule.
const lowerBound = (p) => `${esc(usd(p.sum))}+ <span class="note">(${p.k} of ${p.n} priced)</span>`;
const totalCell = (f, key, fmt) => {
  const priced = f.pricedUsd?.[key];
  if (!isNum(f.totals[key]) && priced?.k > 0) return lowerBound(priced);
  return shown(f.totals[key], fmt);
};
const totalCells = (f) => COLUMNS.slice(2, -1).map(([key, , , fmt]) => `<td class="num">${totalCell(f, key, fmt)}</td>`).join('');
const keyCell = (f, i) => `<th scope="row" class="mono"><label class="fr-key"><input type="radio" class="fr-pick" name="fr-feature" id="fr-pick-${i}" aria-controls="fr-detail-${i}" aria-label="Show the rounds of ${esc(featureLabel(f))}"> ${esc(featureLabel(f))}</label></th>`;

// The detail sits in a sticky wrapper (featureRounds.css) so it stays inside the scroll viewport on a narrow screen.
const detail = (f, i) => `<tr class="fr-detail" id="fr-detail-${i}"><td colspan="${COLUMNS.length}"><div class="fr-detail-inner">
    <h4>${esc(featureLabel(f))} <small>${f.n} ${f.n === 1 ? 'round' : 'rounds'}, in time order</small></h4>
    ${measureBlocks(f, featureLabel(f))}${timeBlock(f, featureLabel(f))}</div></td></tr>`;

// Folders: the plan folders only; a test or explore run's id is named in its round label instead (the API's folders keep both).
const planFolders = (f) => [...new Set(f.rounds.filter((r) => r.skill === 'qa-test-plan').map((r) => r.folder).filter(Boolean))].sort();

const featureBody = (f, i) => `<tbody class="fr-feature${f.key === null ? ' no-key' : ''}" data-feature="${esc(f.key ?? '')}">
    <tr class="fr-row">${keyCell(f, i)}<td>${esc(planFolders(f).join(', ')) || '—'}</td>${totalCells(f)}<td class="num">${f.k} of ${f.n} priced</td></tr>
    ${detail(f, i)}</tbody>`;

// A USD header sort orders the keyed features; the no-feature row stays last.
const ordered = (features, sort) => {
  if (!sort?.column || !SORTABLE.has(sort.column)) return features;
  const keyed = sortRows(features.filter((f) => f.key !== null), sort, (f, column) => f.totals[column]);
  return [...keyed, ...features.filter((f) => f.key === null)];
};

const toggle = () => `<fieldset class="fv-toggle fr-toggle"><legend>Measure</legend>
    ${MEASURES.map((m, i) => `<label><input type="radio" name="fr-measure" value="${m.key}"${i ? '' : ' checked'}> ${esc(m.label)}</label>`).join('')}
  </fieldset>`;

const LEGEND = [
  { cls: 'fv-model-1', label: 'TLA+ steps' }, { cls: 'fr-pbt', label: 'PBT' }, { cls: 'fv-step-a', label: 'agent and lane steps (alternating)' },
  { cls: 'fr-muted', label: 'gate and unrecorded' }, { cls: 'fr-swatch-unavailable', label: 'cost unavailable' },
  { cls: 'fr-ai', label: 'AI time' }, { cls: 'fr-machine', label: 'machine time and machine steps (Bombadil)' }, { cls: 'fv-gate', label: 'owner gate open' },
];

const featureTable = (features, sort) => `<div class="table-scroll"><table class="data-table fr-table" aria-labelledby="h-feature-rounds">
    <thead><tr>${COLUMNS.map(headCell(sort)).join('')}</tr></thead>
    ${ordered(features, sort).map(featureBody).join('')}</table></div>`;

const sectionHead = (desc) => `<div class="section-head"><h2 id="h-feature-rounds">Cost by feature → round</h2>${desc ? `<p>${esc(desc)}</p>` : ''}</div>`;
const DESC = 'qa-test-plan rounds, qa-test-run runs, qa-test-explore runs and qa-wdio-author runs from their task-metric records, grouped by the Jira key. Choose a feature to see its rounds.';

// block: /api/functions new-feature-test featureRounds; tables: { sorts } from the page URL.
export const featureRoundsSection = (block, tables = {}) => {
  if (!block) return '';
  const features = block.features ?? [];
  if (!features.length) return `<section class="section" aria-labelledby="h-feature-rounds">${sectionHead('')}<p class="empty">No plan, run, explore or author round recorded in this span.</p></section>`;
  const body = `${toggle()}${legend(LEGEND, 'Round bar colours')}${featureTable(features, tables.sorts?.[TABLE_ID])}`;
  return `<section class="section fr-section" aria-labelledby="h-feature-rounds">${sectionHead(DESC)}
    ${figure('fr-visual', 'Cost by feature, then by round and step', body, roundStepTable(features),
      'Bars of one measure share a scale within a feature. Gate wall time is an upper bound: the owner may be away.')}</section>`;
};
