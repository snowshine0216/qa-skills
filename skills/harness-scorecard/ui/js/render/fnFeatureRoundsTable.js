// Cost by feature → round (SPEC-plan-run-metrics M5): the accessible table fallback, one row per round step.
// A round with no steps is one row: "cost unavailable" when its usd is null too, else "steps not recorded". A round with
// steps lists them even when its usd is null (its machine time may still be known); unknown cells read "not recorded".
import { compactCount, esc, usd } from '../format.js';
import { NOT_RECORDED, isNum, tableFallback } from './formalSvg.js';
import { roundLabel, secs } from './fnFeatureRoundsBars.js';
import { modelEffortCell } from './fnCostStepTickets.js';

export const featureLabel = (feature) => feature.key ?? 'No feature';

const cell = (v, fmt) => (isNum(v) ? esc(fmt(v)) : NOT_RECORDED);
// A step's own model and effort (the record names them on every step that spent tokens).
const stepIdentity = (s) => ({ models: typeof s.model === 'string' ? [s.model] : [], efforts: typeof s.effort === 'string' ? [s.effort] : [] });
const stepRow = (head) => (s) => [`${esc(head)}: ${esc(s.name)}`, esc(s.group), cell(s.llm_cost_usd, usd), cell(s.tokens, compactCount), cell(s.ai_seconds, secs), cell(s.machine_seconds, secs), modelEffortCell(stepIdentity(s))];
const blankRow = (head, text) => [`${esc(head)}: ${esc(text)}`, '', '', '', '', '', ''];

const roundRows = (feature) => (round) => {
  const head = `${featureLabel(feature)} · ${roundLabel(round)}`;
  if (!Array.isArray(round.steps)) return [blankRow(head, round.usd === null ? 'cost unavailable' : 'steps not recorded')];
  return round.steps.map(stepRow(head));
};

export const roundStepTable = (features) => tableFallback('Cost by step per round, per feature',
  ['Feature · round: step', 'Group', 'USD', 'Tokens', 'AI time', 'Machine time', 'Model · effort'],
  features.flatMap((f) => f.rounds.flatMap(roundRows(f))));
