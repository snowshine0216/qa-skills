// Cost by feature → round (SPEC-plan-run-metrics M5): the accessible table fallback, one row per round step.
// A round with no cost (usd null) is one row reading "cost unavailable"; one with no steps, "steps not recorded".
import { compactCount, esc, usd } from '../format.js';
import { NOT_RECORDED, isNum, tableFallback } from './formalSvg.js';
import { roundLabel, secs } from './fnFeatureRoundsBars.js';

export const featureLabel = (feature) => feature.key ?? 'No feature';

const cell = (v, fmt) => (isNum(v) ? esc(fmt(v)) : NOT_RECORDED);
const stepRow = (head) => (s) => [`${esc(head)}: ${esc(s.name)}`, esc(s.group), cell(s.llm_cost_usd, usd), cell(s.tokens, compactCount), cell(s.ai_seconds, secs), cell(s.machine_seconds, secs)];
const blankRow = (head, text) => [`${esc(head)}: ${esc(text)}`, '', '', '', '', ''];

const roundRows = (feature) => (round) => {
  const head = `${featureLabel(feature)} · ${roundLabel(round)}`;
  if (round.usd === null) return [blankRow(head, 'cost unavailable')];
  if (!Array.isArray(round.steps)) return [blankRow(head, 'steps not recorded')];
  return round.steps.map(stepRow(head));
};

export const roundStepTable = (features) => tableFallback('Cost by step per round, per feature',
  ['Feature · round: step', 'Group', 'USD', 'Tokens', 'AI time', 'Machine time'],
  features.flatMap((f) => f.rounds.flatMap(roundRows(f))));
