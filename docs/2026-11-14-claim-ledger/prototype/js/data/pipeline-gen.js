// Generates SAMPLE Grok-pipeline TC rows: one row per failed TC the Review Bot handled.
import { chance, intBelow, pick } from './random.js';
import { addDays, daysBetween } from './dates.js';
import {
  CUTOFF, FALLBACK_REASONS, FIX_STEP_RATES, MODELS, NOT_ASSESSED, RISKY_FLAGS, SNAPSHOT_DATE, TRIAGE, VIEWS,
} from './catalog.js';

const SPAN_DAYS = daysBetween(CUTOFF, SNAPSHOT_DATE) + 1;
const HAND_CHECK_RATE = { 'Possible prod': 1, Script: 0.28, 'Env / infra': 0.2 };
const TRUE_PRODUCT_RATE = { 'Possible prod': 0.45, Script: 0.05, 'Env / infra': 0.04, 'Image / baseline': 0.02 };
const FIXABLE = new Set(['Script', 'Image / baseline']);

const handVerdict = (random, triage, isProduct) => {
  if (triage === 'Not assessed') return { hand: null, fallbackReason: NOT_ASSESSED };
  if (!chance(random, HAND_CHECK_RATE[triage] ?? 0)) return { hand: null, fallbackReason: null };
  if (chance(random, 0.25)) return { hand: 'Fallback', fallbackReason: pick(random, FALLBACK_REASONS) };
  const saysProduct = isProduct ? chance(random, 0.9) : chance(random, 0.06);
  return { hand: saysProduct ? 'Product' : 'Hand pass (script)', fallbackReason: null };
};

const misclassification = (random, triage, isProduct, hand, handed) => {
  if (!isProduct || triage === 'Possible prod') return null;
  if (hand === 'Product') return 'flip';
  if (handed && chance(random, 0.5)) return 'fixBounce';
  return chance(random, 0.4) ? 'lateDefect' : null;
};

const defectOutcome = (random, ageDays, isProduct) => {
  if (ageDays < 10 && chance(random, 0.6)) return 'pending';
  if (isProduct) return pick(random, [['confirmed', 90], ['wontFix', 4], ['rejected', 6]]);
  return chance(random, 0.7) ? 'rejected' : 'confirmed';
};

const advance = (random, step) => (step < 6 && chance(random, FIX_STEP_RATES[step]) ? advance(random, step + 1) : step);

const mergeOutcome = (random, ageDays) => {
  const daysSinceMerge = ageDays - 4;
  if (daysSinceMerge < 3) return { step: 6, after: 'pending' };
  return chance(random, 0.83) ? { step: 7, after: 'green' } : { step: 6, after: 'refailed' };
};

const fixOutcome = (random, ageDays, bounced) => {
  if (bounced) return { step: 1, after: null, risky: null, bounced: true };
  const reached = advance(random, 0);
  const merged = reached === 6 ? mergeOutcome(random, ageDays) : { step: reached, after: null };
  const risky = reached >= 5 && chance(random, 0.15) ? { flag: pick(random, RISKY_FLAGS), approved: chance(random, 0.6) } : null;
  return { ...merged, risky, bounced: false, pr: reached >= 5 ? `#demo-${100 + intBelow(random, 900)}` : null };
};

const tcRow = (random, index) => {
  const date = addDays(CUTOFF, intBelow(random, SPAN_DAYS));
  const view = pick(random, VIEWS.map((v) => [v, v.weight]));
  const triage = pick(random, TRIAGE);
  const isProduct = chance(random, TRUE_PRODUCT_RATE[triage] ?? 0);
  const { hand, fallbackReason } = handVerdict(random, triage, isProduct);
  const handed = FIXABLE.has(triage) && hand !== 'Product' && hand !== 'Fallback' && chance(random, 0.4);
  const misclass = misclassification(random, triage, isProduct, hand, handed);
  const ageDays = daysBetween(date, SNAPSHOT_DATE);
  const filed = misclass === 'lateDefect' || (hand === 'Product' && chance(random, 0.85));
  return Object.freeze({
    id: `TCDEMO_${String(index + 1).padStart(3, '0')}`,
    date,
    view: view.view,
    job: pick(random, view.jobs.map((job) => [job, 1])),
    project: view.project,
    model: pick(random, MODELS.map((m) => [m.model, m.weight])),
    triage,
    hand,
    fallbackReason,
    misclass,
    defect: filed ? { key: `DEMO-${1000 + index}`, outcome: defectOutcome(random, ageDays, isProduct) } : null,
    fix: handed ? fixOutcome(random, ageDays, misclass === 'fixBounce') : null,
  });
};

export const generateTcs = (random, count) => Array.from({ length: count }, (_, index) => tcRow(random, index));
