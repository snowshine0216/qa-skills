// Stage 2 cost cells per skill (SPEC-stage-2-receipts §5, METRICS-CATALOG §3 "Cost per success").
// costRow builds a small view model per cell; cellHtml turns it into HTML. Never a misleading 0:
// empty cells say why (no reported cost, before receipts, still pending, not reported).
import { esc, plural, usd } from '../format.js';
import { errorText, isNumeric, partialTitle, ratioFacts, unavailableText, valueText } from './result.js';

// Mirrors scripts/lib/metrics/costSkills.mjs (a test keeps them equal); labels match the scorecard rows.
export const COST_SKILLS = Object.freeze([
  { key: 'fix', label: 'Grok Fix Bot', success: 'fix.success' },
  { key: 'fixdirect', label: 'qa-wdio-fix-jobs', success: 'fixdirect.success' },
  { key: 'plan', label: 'qa-test-plan', success: 'plan.approved' },
  { key: 'author', label: 'qa-wdio-author', success: 'author.merged' },
  { key: 'run', label: 'qa-test-run', success: 'run.detection.precision' },
  { key: 'review', label: 'Grok Review Bot', success: 'review.coverage' },
  { key: 'hand', label: 'Grok Test Bot', success: 'hand.conclusive' },
  { key: 'verify', label: 'RTT verify (strategy-test)', success: 'verify.decided' },
  { key: 'areview', label: 'automation-review', success: 'areview.coverage' },
  { key: 'areviewhand', label: 'automation-review hand check', success: 'areviewhand.conclusive' },
].map(Object.freeze));
export const COST_SKILL_KEYS = COST_SKILLS.map((s) => s.key);
export const SUCCESS_METRIC = Object.freeze(Object.fromEntries(COST_SKILLS.map((s) => [s.key, s.success])));
export const skillLabel = (key) => COST_SKILLS.find((s) => s.key === key)?.label ?? key;

const empty = (note, title = '') => ({ kind: 'empty', text: '—', note, title });

const settledOf = (r) => (r.kind === 'ratio' ? r.settled : r.n) ?? 0;
const pendingOf = (r) => (r.kind === 'ratio' ? r.notes?.pendingRuns : r.pending) ?? 0;

// Nothing settled since receipts: say whether runs are still pending or all came before receipts.
const waitingCell = (r) => {
  if (settledOf(r) > 0) return null;
  if (pendingOf(r) > 0) return empty(`${plural(pendingOf(r), 'run')} still pending`, 'Pending runs are left out of spend and successes until they settle.');
  const before = r.notes?.beforeReceipts ?? 0;
  if (before > 0) return empty(`before receipts (since ${r.notes.receiptsSince})`, `${plural(before, 'run')} ran before the session stamps shipped; there is no backfill.`);
  return null;
};

// Cost cells are narrow: a short chip, with the source named in the tooltip.
const errorCell = (r) => {
  const gap = (r.reason ?? '').startsWith('SOURCE_NOT_COLLECTED');
  return { kind: 'error', text: gap ? 'Not collected yet' : 'Couldn’t calculate', title: errorText(r), tone: gap ? 'pending' : 'fail' };
};

// One result → one cell view model: { kind: value | empty | error | stage, text, note, title, partial }.
export const cellOf = (r, { title = '', note = null } = {}) => {
  if (!r) return empty('');
  if (r.state === 'later-stage') return { kind: 'stage', text: r.reason === 'STAGE_3' ? 'Stage 3' : r.reason };
  if (r.state === 'error') return errorCell(r);
  if (r.state === 'unavailable') return waitingCell(r) ?? empty(unavailableText(r));
  const shownNote = note ?? (r.kind === 'ratio' ? '' : `${r.k} / ${r.n}`);
  return { kind: 'value', text: valueText(r), note: shownNote, title, partial: r.state === 'partial' ? partialTitle(r) : null };
};

const coverageTitle = (r) => {
  if (!r || r.kind === 'ratio' || !Number.isInteger(r.n)) return '';
  const since = r.notes?.receiptsSince ?? '';
  const extra = [r.pending ? `${r.pending} pending` : '', r.notes?.beforeReceipts ? `${r.notes.beforeReceipts} before receipts` : ''].filter(Boolean);
  return [`Cost reported for ${r.k} of ${r.n} settled runs since ${since}`, ...extra].join(' · ');
};

const costTitle = (cost, perRun) =>
  [ratioFacts(cost), isNumeric(perRun) ? `${usd(perRun.value)} per run` : ''].filter(Boolean).join(' · ');

const NOT_REPORTED = 'Sessions reported tokens but no USD (Codex does not report cost). See Tokens / success.';

// The three cost cells of one skill key.
export const costRow = (byId, key) => {
  const get = (metric) => byId.get(`${metric}:${key}`);
  const [cost, tokens, coverage] = [get('cost.per-success'), get('tokens.per-success'), get('cost.coverage')];
  const tokensOnly = cost?.state === 'unavailable' && isNumeric(tokens);
  return {
    cost: tokensOnly ? empty('not reported', NOT_REPORTED) : cellOf(cost, { title: cost ? costTitle(cost, get('cost.per-run')) : '' }),
    coverage: cellOf(coverage, { title: coverageTitle(coverage) }),
    tokens: cellOf(tokens, { title: tokens ? ratioFacts(tokens) : '' }),
  };
};

const titleAttr = (title) => (title ? ` title="${esc(title)}"` : '');

export const cellHtml = (cell) => {
  if (cell.kind === 'stage') return `<span class="stage-tag">${esc(cell.text)}</span>`;
  if (cell.kind === 'error') return `<span class="chip chip-${cell.tone}"${titleAttr(cell.title)}>${esc(cell.text)}</span>`;
  if (cell.kind === 'empty') return `<span class="note"${titleAttr(cell.title)}>${esc(cell.text)}${cell.note ? ` ${esc(cell.note)}` : ''}</span>`;
  const note = cell.note ? ` <span class="note">${esc(cell.note)}</span>` : '';
  const badge = cell.partial ? ` <span class="chip chip-block" title="${esc(cell.partial)}">partial</span>` : '';
  return `<span class="cost-value"${titleAttr(cell.title)}><b>${esc(cell.text)}</b>${note}</span>${badge}`;
};

const COLUMNS = [['cost', 'Cost / success'], ['coverage', 'Coverage'], ['tokens', 'Tokens / success']];
export const COST_HEADERS = COLUMNS.map(([, label]) => `<th scope="col" class="cost-col">${label}</th>`).join('');

export const renderCostCells = (row) =>
  row ? COLUMNS.map(([c]) => `<td class="cost-col">${cellHtml(row[c])}</td>`).join('') : COLUMNS.map(() => '<td class="cost-col"><span class="note">—</span></td>').join('');

// Phone width: the same three cells as one secondary line under the skill name.
export const renderCostInline = (row) =>
  `<div class="cost-inline">${COLUMNS.map(([c, label]) => `<span><span class="note">${label}</span> ${cellHtml(row[c])}</span>`).join('')}</div>`;

// Sessions that paid for runs of two skills (§4.3) are never spend for either; Data coverage lists them.
export const sharedSessions = (results) => {
  const byId = new Map(results.map((r) => [r.metricId, r]));
  const skills = COST_SKILLS
    .map((s) => ({ key: s.key, label: s.label, shared: byId.get(`cost.coverage:${s.key}`)?.notes?.sharedCrossSkill }))
    .filter((s) => (s.shared?.sessions ?? 0) > 0)
    .map(({ key, label, shared }) => ({ key, label, sessions: shared.sessions, costUsd: shared.costUsd ?? 0, sessionIds: shared.sessionIds ?? [] }));
  return { skills, distinct: new Set(skills.flatMap((s) => s.sessionIds)).size };
};

export const renderSharedSessions = ({ skills, distinct }) => {
  if (!skills.length) return '';
  const items = skills.map((s) => `<li>${esc(s.label)}: ${plural(s.sessions, 'session')}, ${s.costUsd > 0 ? usd(s.costUsd) : 'no reported cost'}, not counted</li>`).join('');
  return `<div class="shared-sessions">
    <p><b>${plural(distinct, 'session')} shared across skills, not counted for any skill</b></p>
    <p class="note">A session that paid for runs of more than one skill is never split between them, so its spend is left out of every cost column.</p>
    <ul class="note">${items}</ul></div>`;
};
