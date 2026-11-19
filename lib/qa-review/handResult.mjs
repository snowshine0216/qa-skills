// The final hand-check record (SPEC-hand-check; SPEC-outcomes "Checkpoint D fixes"). Pure.
// hand-resume writes hand/<slug>.json with kind HandResult; only that final record counts. The
// agent's own output in the same folder never does. automation-review's history and the scorecard's
// areview reader both read hand files through handFromFile.
import { parseRunId } from './ids.mjs';
import { runIdOfCaseId } from './handoff.mjs';
import { isHandVerdict } from './outcome.mjs';

// The same check as automation-review's rules/dates isDate (YYYY-MM-DD that Date.parse accepts).
const DATE = /^\d{4}-\d{2}-\d{2}$/;
const isDate = (value) => typeof value === 'string' && DATE.test(value) && !Number.isNaN(Date.parse(`${value}T00:00:00Z`));

/** One hand result as history stores it; `extra` gives when, caseId, runId and source. */
export const handRecord = (h, extra) => ({
  verdict: h.verdict, when: extra.when, class: h.class ?? null, jira: h.jira ?? null, knownRef: h.knownRef ?? null,
  caseId: extra.caseId, runId: extra.runId, source: extra.source,
});

// A hand check of `runId` may also cover an earlier open call of the same profile (T18): its
// hand/<slug>.json then names that earlier caseId.
const callRunOf = (runId, caseId) => {
  const callRun = runIdOfCaseId(caseId);
  return callRun !== null && parseRunId(callRun)?.profile === parseRunId(runId)?.profile ? callRun : null;
};

/**
 * A hand/<slug>.json of `runId` → { caseKey, hand } or { error }. Only the final record
 * hand-resume writes (kind HandResult) counts: the agent's own output never reaches history.
 */
export const handFromFile = (runId, h) => {
  if (h?.kind !== 'HandResult') return { error: 'not a final HandResult record' };
  const callRun = typeof h?.caseId === 'string' ? callRunOf(runId, h.caseId) : null;
  if (callRun === null) return { error: 'caseId is not of this profile' };
  if (!isHandVerdict(h.verdict)) return { error: `invalid verdict ${JSON.stringify(h.verdict)}` };
  if (!isDate(h.when)) return { error: 'when is not YYYY-MM-DD' };
  return { caseKey: h.caseId.slice(callRun.length + 1), hand: handRecord(h, { when: h.when, caseId: h.caseId, runId, source: 'hand-file' }) };
};
