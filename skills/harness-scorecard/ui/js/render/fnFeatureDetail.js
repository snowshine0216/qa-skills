// New feature test → By feature: the rounds of a feature under its row (SPEC-nft-tab-layout L4; SPEC-plan-run-metrics
// M5). Pure HTML from the /api/functions featureRounds block. A rounds feature joins its by-feature row by key; one
// with no row (the no-feature group, key null, included) is appended. Its key cell gets a radio (fr-pick) that shows a
// detail row right under it (featureRounds.css, no script): a facts line with the rounds-only columns, then the round
// bars and the time bars (fnFeatureRoundsBars.js). Unknown reads "not recorded", never 0; a partly priced USD reads
// "$X+ (k of n priced)". The Measure toggle and the legend sit above the table, the round-step fallback below it.
import { esc, usd, whole } from '../format.js';
import { NOT_RECORDED, isNum, legend, minutes } from './formalSvg.js';
import { MEASURES, measureBlocks, secs, timeBlock } from './fnFeatureRoundsBars.js';
import { featureLabel, roundStepTable } from './fnFeatureRoundsTable.js';

const shown = (v, fmt) => (isNum(v) ? esc(fmt(v)) : `<span class="note">${NOT_RECORDED}</span>`);
const gate = (s) => minutes(s * 1000);

// [totals field, label, format]: the rounds columns the by-feature table does not have.
const FACTS = [
  ['exploreUsd', 'Explore USD', usd], ['tlaUsd', 'TLA+ USD', usd], ['pbtUsd', 'PBT USD', usd],
  ['machineSeconds', 'Machine time', secs], ['ownerMinutes', 'Owner minutes', (m) => `${whole(m)} min`],
  ['planGateSeconds', 'Plan gate', gate], ['runGateSeconds', 'Run gate', gate],
];

// A USD total with some rounds unpriced: the priced rounds' USD (pricedUsd, the API's lower bound) and k of n.
const lowerBound = (p) => `${esc(usd(p.sum))}+ <span class="note">(${p.k} of ${p.n} priced)</span>`;
const factValue = (f, key, fmt) => {
  const priced = f.pricedUsd?.[key];
  if (!isNum(f.totals[key]) && priced?.k > 0) return lowerBound(priced);
  return shown(f.totals[key], fmt);
};

// Plan folders only; a test or explore run's id is named in its round label instead.
const planFolders = (f) => [...new Set(f.rounds.filter((r) => r.skill === 'qa-test-plan').map((r) => r.folder).filter(Boolean))].sort();

const fact = (label, value) => `<span class="fr-fact">${esc(label)} <b>${value}</b></span>`;
const factsLine = (f) => [
  fact('Plan folders', esc(planFolders(f).join(', ')) || '—'),
  ...FACTS.map(([key, label, fmt]) => fact(label, factValue(f, key, fmt))),
  `<span class="fr-fact">${f.k} of ${f.n} priced</span>`,
].join(' · ');

// rounds: a featureRounds feature with its index in the block (ids stay stable under any sort or page).
export const pickControl = (rounds, label) => `<label class="fr-key"><input type="radio" class="fr-pick" name="fr-feature" id="fr-pick-${rounds.index}" aria-controls="fr-detail-${rounds.index}" aria-label="Show the rounds of ${esc(label)}"> ${esc(label)}</label>`;

// The detail sits in a sticky wrapper (featureRounds.css) so it stays inside the scroll viewport on a narrow screen.
export const detailRow = (rounds, colspan) => {
  const label = featureLabel(rounds);
  return `<tr class="fr-detail" id="fr-detail-${rounds.index}"><td colspan="${colspan}"><div class="fr-detail-inner">
    <h4>${esc(label)} <small>${rounds.n} ${rounds.n === 1 ? 'round' : 'rounds'}, in time order</small></h4>
    <p class="fr-facts">${factsLine(rounds)}</p>
    ${measureBlocks(rounds, label)}${timeBlock(rounds, label)}</div></td></tr>`;
};

// features: the by-feature rows; block: featureRounds (or none). A matched row carries `rounds`; the no-feature group
// (key null) joins the by-feature no-key row ("(no feature key)") when there is one; any other unmatched rounds
// feature becomes a rounds-only row keyed by its label.
const isNoKeyRow = (f) => f.key.startsWith('(');
const roundsFor = (byKey, noKeyRounds, noKeyRow) => (f) => {
  if (byKey.has(f.key)) return { ...f, rounds: byKey.get(f.key) };
  return f === noKeyRow && noKeyRounds ? { ...f, rounds: noKeyRounds } : f;
};

export const withRounds = (features, block) => {
  const rounds = (block?.features ?? []).map((f, index) => ({ ...f, index }));
  const byKey = new Map(rounds.filter((r) => r.key !== null).map((r) => [r.key, r]));
  const noKeyRounds = rounds.find((r) => r.key === null) ?? null;
  const noKeyRow = features.find(isNoKeyRow) ?? null;
  const keys = new Set(features.map((f) => f.key));
  const matched = features.map(roundsFor(byKey, noKeyRounds, noKeyRow));
  const appended = rounds.filter((r) => (r.key === null ? !noKeyRow : !keys.has(r.key)))
    .map((r) => ({ key: featureLabel(r), roundsOnly: true, noKey: r.key === null, rounds: r }));
  return [...matched, ...appended];
};

const toggle = () => `<fieldset class="fv-toggle fr-toggle"><legend>Measure</legend>
    ${MEASURES.map((m, i) => `<label><input type="radio" name="fr-measure" value="${m.key}"${i ? '' : ' checked'}> ${esc(m.label)}</label>`).join('')}
  </fieldset>`;

const LEGEND = [
  { cls: 'fv-model-1', label: 'TLA+ steps' }, { cls: 'fr-pbt', label: 'PBT' }, { cls: 'fv-step-a', label: 'agent and lane steps (alternating)' },
  { cls: 'fr-muted', label: 'gate and unrecorded' }, { cls: 'fr-swatch-unavailable', label: 'cost unavailable' },
  { cls: 'fr-ai', label: 'AI time' }, { cls: 'fr-machine', label: 'machine time and machine steps (Bombadil)' }, { cls: 'fv-gate', label: 'owner gate open' },
];
const NOTE = 'Choose a feature to see its rounds. Bars of one measure share a scale within a feature. Gate wall time is an upper bound: the owner may be away.';

// Above the table: the Measure toggle, the legend and the note. Below it: every round's steps as a table.
export const roundsControls = () => `<div class="fr-controls">${toggle()}${legend(LEGEND, 'Round bar colours')}<p class="note">${esc(NOTE)}</p></div>`;
export const roundsFallback = (block) => roundStepTable(block.features);
