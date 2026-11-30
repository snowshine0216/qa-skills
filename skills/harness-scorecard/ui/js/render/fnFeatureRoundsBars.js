// Cost by feature → round (SPEC-plan-run-metrics M5): the bars of one chosen feature. Pure HTML + inline SVG.
// One stacked bar per round and measure, one segment per step: TLA+ steps take the Formal tab's fv-model-*
// classes, PBT its own colour, a machine step (qa-test-explore's Bombadil) the machine-time colour, agent / lane /
// subagent steps alternate two shades, gate and unrecorded steps are muted. A round whose value for the chosen measure is unknown (USD: usd null; tokens, AI or machine time:
// that total null) is a hatched empty bar labelled by measure ("cost unavailable", "tokens not recorded", ...),
// never 0. Otherwise its steps are drawn; a step with no value for the measure adds nothing.
// A second bar per round shows time: AI, then machine, then the owner's gate clock, with the reported minutes.
import { compactCount, duration, esc, usd, whole } from '../format.js';
import { NOT_RECORDED, barRow, isNum, minutes, stackedSvg } from './formalSvg.js';
import { modelEffortText } from './fnCostStepTickets.js';

export const secs = (s) => (isNum(s) ? duration(s * 1000) : NOT_RECORDED);

// key: the radio value; step: the step field; total: the round totals field; missing: the hatched bar's text.
export const MEASURES = [
  { key: 'usd', step: 'llm_cost_usd', total: 'usd', label: 'USD', fmt: (v) => usd(v), missing: 'cost unavailable' },
  { key: 'tokens', step: 'tokens', total: 'tokens', label: 'tokens', fmt: (v) => `${compactCount(v)} tokens`, missing: 'tokens not recorded' },
  { key: 'ai', step: 'ai_seconds', total: 'aiSeconds', label: 'AI time', fmt: secs, missing: 'AI time not recorded' },
  { key: 'machine', step: 'machine_seconds', total: 'machineSeconds', label: 'machine time', fmt: secs, missing: 'machine time not recorded' },
];

const MODEL_CLS = { 'model-author': 'fv-model-1', 'model-run': 'fv-model-2', coverage: 'fv-model-3' };
const MUTED = new Set(['gate', 'unrecorded']);

// One class per step: TLA+ by name (else by its place among the TLA+ steps), the rest by group.
const stepClasses = (steps) => steps.reduce((acc, s) => {
  if (s.group === 'tla') return { ...acc, tla: acc.tla + 1, out: [...acc.out, MODEL_CLS[s.name] ?? `fv-model-${(acc.tla % 3) + 1}`] };
  if (s.group === 'pbt') return { ...acc, out: [...acc.out, 'fr-pbt'] };
  if (s.group === 'machine') return { ...acc, out: [...acc.out, 'fr-machine'] };
  if (MUTED.has(s.group)) return { ...acc, out: [...acc.out, 'fr-muted'] };
  return { ...acc, work: acc.work + 1, out: [...acc.out, `fv-step-${acc.work % 2 ? 'b' : 'a'}`] };
}, { tla: 0, work: 0, out: [] }).out;

const runIdOf = (round) => (typeof round.id === 'string' && round.id.includes('@run-') ? round.id.split('@run-')[1] : round.folder);

export const roundLabel = (round) => {
  if (round.skill === 'qa-test-plan') return `plan r${round.n ?? '?'} / ${round.verdict ?? NOT_RECORDED} → ${round.decision ?? 'no decision'}`;
  if (round.skill === 'qa-test-run') return `run ${runIdOf(round) ?? NOT_RECORDED}`;
  if (round.skill === 'qa-test-explore') return `explore ${round.folder ?? NOT_RECORDED}`;
  if (round.skill === 'qa-wdio-author') return `author ${round.folder ?? NOT_RECORDED}`;
  return `${round.skill} ${round.folder ?? ''}`.trim();
};

// A test or explore run's folder is its run id, already in the label ("run <RUN_ID>", "explore <runId>"), so its meta
// is the skill version only.
const LABELLED_BY_RUN = new Set(['qa-test-run', 'qa-test-explore']);
const metaText = (round) => [LABELLED_BY_RUN.has(round.skill) ? null : round.folder, `${round.skill}${round.harnessVersion ? ` ${round.harnessVersion}` : ''}`].filter(Boolean).join(' · ');
const unstamped = (round) => {
  const n = round.totals?.unstampedActivity;
  return isNum(n) && n > 0 ? ` <small class="fr-unstamped">${n} unstamped ${n === 1 ? 'activity' : 'activities'}: agent work outside every stamped session</small>` : '';
};
const valueHtml = (round, main) => `<b>${esc(main)}</b> <small>${esc(metaText(round))}</small>${unstamped(round)}`;

const unavailableSvg = (label, missing) => `<svg class="fv-bar fr-bar-unavailable" viewBox="0 0 100 10" preserveAspectRatio="none" role="img" aria-label="${esc(label)}: ${esc(missing)}" focusable="false"><rect class="fr-hatch" x="0" y="0" width="100" height="10"></rect></svg>`;

const stepParts = (round, m) => {
  if (!Array.isArray(round.steps)) return [{ value: round.totals[m.total], cls: 'fv-step-a', data: { step: 'steps not recorded' }, label: 'steps not recorded' }];
  const classes = stepClasses(round.steps);
  return round.steps.map((s, i) => ({
    value: s[m.step], cls: classes[i], data: { step: s.name, group: s.group },
    label: `${s.name} (${s.group}): ${isNum(s[m.step]) ? m.fmt(s[m.step]) : NOT_RECORDED}`,
  }));
};

const measureRound = (m, scale, featureLabel) => (round) => {
  const label = roundLabel(round);
  const name = `${featureLabel} ${label}`;
  const total = m.key === 'usd' ? round.usd : round.totals[m.total];
  if (!isNum(total)) return `<div class="fr-round fr-unavailable">${barRow(label, unavailableSvg(name, m.missing), valueHtml(round, m.missing))}</div>`;
  const parts = stepParts(round, m);
  const svg = stackedSvg(parts, { label: `${name} ${m.label} by step: ${parts.map((p) => p.label).join('; ')}`, scale });
  return `<div class="fr-round">${barRow(label, svg, valueHtml(round, m.fmt(total)))}</div>`;
};

const scaleOf = (values) => Math.max(0, ...values.filter(isNum)) || undefined;

export const measureBlocks = (feature, featureLabel) => MEASURES.map((m) => {
  const scale = scaleOf(feature.rounds.map((r) => r.totals[m.total]));
  return `<div class="fr-measure fr-measure-${m.key}" data-measure="${m.key}">${feature.rounds.map(measureRound(m, scale, featureLabel)).join('')}</div>`;
}).join('');

// Time: AI seconds, machine seconds, then the owner's gate clock; the reported minutes sit beside it.
const timeParts = (t) => [
  { value: t.aiSeconds, cls: 'fr-ai', data: { part: 'ai' }, label: `AI ${secs(t.aiSeconds)}` },
  { value: t.machineSeconds, cls: 'fr-machine', data: { part: 'machine' }, label: `machine ${secs(t.machineSeconds)}` },
  { value: t.gateWallSeconds, cls: 'fv-gate', data: { part: 'owner' }, label: `owner gate open ${gateText(t.gateWallSeconds)}` },
];
const gateText = (s) => (isNum(s) ? minutes(s * 1000) : NOT_RECORDED);
const reported = (m) => (isNum(m) ? `${whole(m)} min` : NOT_RECORDED);
const timeTotal = (t) => [t.aiSeconds, t.machineSeconds, t.gateWallSeconds].filter(isNum).reduce((a, b) => a + b, 0);

// The distinct models and thinking efforts of a round's attempts, first-seen order ('no-llm' / 'none' / 'unknown' are not models).
const NOT_A_MODEL = new Set(['none', 'no-llm', 'unknown', '']);
const distinct = (values) => [...new Set(values.filter((v) => typeof v === 'string' && !NOT_A_MODEL.has(v)))];
export const roundIdentity = (round) => {
  const attempts = Array.isArray(round.attempts) ? round.attempts : [];
  return { models: distinct(attempts.map((a) => a.model)), efforts: distinct(attempts.flatMap((a) => String(a.thinking_effort ?? '').split('/'))) };
};
const identityText = (round) => modelEffortText(roundIdentity(round)) ?? 'model not recorded';

const timeRound = (scale, featureLabel) => (round) => {
  const t = round.totals;
  const label = roundLabel(round);
  const parts = timeParts(t);
  const text = `AI ${secs(t.aiSeconds)} · machine ${secs(t.machineSeconds)} · gate ${gateText(t.gateWallSeconds)} · reported ${reported(t.ownerMinutes)} · ${identityText(round)}`;
  const svg = stackedSvg(parts, { label: `${featureLabel} ${label} time: ${parts.map((p) => p.label).join('; ')}; owner reported ${reported(t.ownerMinutes)}`, scale });
  return `<div class="fr-round">${barRow(label, svg, `<span>${esc(text)}</span>`)}</div>`;
};

export const timeBlock = (feature, featureLabel) => {
  const scale = scaleOf(feature.rounds.map((r) => timeTotal(r.totals)));
  return `<div class="fr-time"><h4>Time per round <small>AI, then machine, then the owner's gate clock</small></h4>${feature.rounds.map(timeRound(scale, featureLabel)).join('')}</div>`;
};
