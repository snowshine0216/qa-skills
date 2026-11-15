// Generates SAMPLE rows for the non-pipeline lanes, plus daily Jenkins health per view.
import { chance, intBelow, pick } from './random.js';
import { addDays, daysBetween } from './dates.js';
import { BLOCK_REASONS, CUTOFF, MODELS, SNAPSHOT_DATE, VERIFY_PROJECTS, VIEWS } from './catalog.js';

const SPAN_DAYS = daysBetween(CUTOFF, SNAPSHOT_DATE) + 1;
const RENAME_DATE = '2026-11-01'; // before this, a successful verification was labelled ai-fix-confirmation

const randomDate = (random) => addDays(CUTOFF, intBelow(random, SPAN_DAYS));
const randomModel = (random) => pick(random, MODELS.map((m) => [m.model, m.weight]));

const verifyRow = (random, index) => {
  const date = randomDate(random);
  const label = chance(random, 0.78) ? 'pass' : 'block';
  return Object.freeze({
    key: `DEMO-${2000 + index}`,
    date,
    project: pick(random, VERIFY_PROJECTS),
    model: randomModel(random),
    label,
    legacy: label === 'pass' && date < RENAME_DATE && chance(random, 0.5),
    reopened: label === 'pass' && chance(random, 0.06),
    blockReason: label === 'block' ? pick(random, BLOCK_REASONS) : null,
  });
};

// ok: true/false; null = still pending (only when pendingIfYoung and the row is < 10 days old).
const simpleRow = (random, { projects, okRate, pendingIfYoung = false }) => {
  const date = randomDate(random);
  const young = pendingIfYoung && daysBetween(date, SNAPSHOT_DATE) < 10 && chance(random, 0.5);
  return Object.freeze({
    date,
    project: pick(random, projects),
    model: randomModel(random),
    ok: young ? null : chance(random, okRate),
  });
};

const rows = (random, count, make) => Array.from({ length: count }, (_, index) => make(random, index));

const healthRows = (random) =>
  Array.from({ length: SPAN_DAYS }, (_, day) => addDays(CUTOFF, day)).flatMap((date) =>
    VIEWS.map((v) => {
      const passRate = Math.min(1, Math.max(0, v.passBase + (random() - 0.5) * 0.12));
      return Object.freeze({ date, view: v.view, jobs: v.dailyJobs, passed: Math.round(v.dailyJobs * passRate) });
    }),
  );

export const generateLanes = (random) => ({
  verify: rows(random, 64, verifyRow),
  planScenario: rows(random, 131, (r) => simpleRow(r, { projects: [['BCIN', 3], ['BCVE', 1]], okRate: 0.73 })),
  runFinding: rows(random, 13, (r) => simpleRow(r, { projects: [['BCIN', 2], ['BCVE', 1]], okRate: 0.7 })),
  runDefect: rows(random, 7, (r) => simpleRow(r, { projects: [['BCIN', 2], ['BCVE', 1]], okRate: 0.83, pendingIfYoung: true })),
  fixDirect: rows(random, 58, (r) => simpleRow(r, { projects: [['BCIN', 3], ['BCDA', 1]], okRate: 0.36, pendingIfYoung: true })),
  authorPr: rows(random, 7, (r) => simpleRow(r, { projects: [['BCIN', 1]], okRate: 0.57 })),
  escape: rows(random, 31, (r) => simpleRow(r, { projects: VERIFY_PROJECTS, okRate: 0.065 })),
});

export const generateHealth = healthRows;
