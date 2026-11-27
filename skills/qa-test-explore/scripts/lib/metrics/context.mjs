// The explore_run record context (X7a). PURE. Flat string | number | null values; no key names a password
// (lib/credentialExposure refuses one). Counts from summary.json (qa-test-explore-run/v1); the triage counts are
// null until triage.json exists. bombadil_only = triaged real and not found by the scripted run (--new).
import { effortContext } from '../../../../../lib/task-metrics/effort.mjs';
import { candidatesOf } from '../record.mjs';

const list = v => (Array.isArray(v) ? v : []);
const nullish = v => v ?? null;

const triageContext = triage => {
  if (!triage) return { bombadil_only: null, triaged: null };
  const entries = list(triage.entries);
  return { bombadil_only: entries.filter(e => e?.verdict === 'real' && e?.scripted === 'new').length, triaged: entries.length };
};

/** → the record context. */
export const exploreContextOf = ({ summary, triage, sessionCount, unstamped, effort }) => ({
  jira_key: nullish(summary.key), env_id: nullish(summary.inputs?.envId), explore_status: summary.status,
  profile_version: nullish(summary.profile?.version), classes: list(summary.classes).length,
  unknown_classes: list(summary.classes).filter(c => c?.known === null).length, replays: list(summary.replays).length,
  candidates: candidatesOf(summary).length, deferred: list(summary.deferred).length, ...triageContext(triage),
  live_minutes: summary.liveMinutes, runs: list(summary.runs).length, session_count: sessionCount, unstamped_activity: unstamped,
  ...effortContext(effort.byActivity),
});
