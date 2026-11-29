// New feature test → By feature: the Stage cell, its sort order and the pending cost rule
// (SPEC-nft-feature-stage §3, D3). Pure HTML from /api/features `stage` ({ plan, run, explore }).
import { chip } from './primitives.js';

const TONES = Object.freeze({ 'in-progress': 'pending', approved: 'ok', finished: 'ok', triaged: 'ok', abandoned: 'block', stopped: 'block', unknown: 'pending' });
const PARTS = Object.freeze([['plan', 'Plan'], ['run', 'Run'], ['explore', 'Explore']]);
const DASH = '<span class="muted">—</span>';

export const stageCell = (stage) => {
  const chips = PARTS.filter(([part]) => stage?.[part]).map(([part, name]) => chip(`${name} · ${stage[part].label}`, TONES[stage[part].state] ?? 'pending'));
  return chips.length ? chips.join(' ') : DASH;
};

// Sort: any work in progress first, then done, then stopped; no stage is empty (null), which sorts last both ways.
const RANK = Object.freeze({ 'in-progress': 0, unknown: 0, approved: 1, finished: 1, triaged: 1, abandoned: 2, stopped: 2 });
export const stageOrder = (f) => {
  const ranks = PARTS.map(([part]) => f.stage?.[part]).filter(Boolean).map((s) => RANK[s.state] ?? 0);
  return ranks.length ? Math.min(...ranks) : null;
};

// A cost column whose record the skill has not written yet: the plan record at the owner-review close, the run
// record when the run finishes or pauses. Pending only while that work is in progress and no record exists.
const PENDING = Object.freeze({
  'qa-test-plan': ['plan', 'Written when owner review closes'],
  'qa-test-run': ['run', 'Written when the run finishes or pauses'],
});
// AI time sums the same records, so it waits for either one while its work is in progress.
const AI_TIME_TITLE = 'Written with the plan or run record';
export const pendingTimeTitle = (f, result) => (result?.reason === 'NO_TASK_METRICS' && ['plan', 'run'].some((part) => f.stage?.[part]?.state === 'in-progress') ? AI_TIME_TITLE : null);

export const pendingCostTitle = (f, field) => {
  const [part, title] = PENDING[field] ?? [];
  return part && f.stage?.[part]?.state === 'in-progress' ? title : null;
};
