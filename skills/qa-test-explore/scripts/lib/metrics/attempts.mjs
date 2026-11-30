// The explore_run attempts (X7a). PURE. One `session` attempt per stamped session in time order, priced with
// costRow over the session's clipped usage (main thread and subagents); a session without usage (no transcript,
// another runtime) costs null (`unavailable`). Outcome: the last attempt carries the explore status (summary.json
// status ok | invalid | stopped); an earlier one is `continued` — a later session (triage, improve) went on with the
// same run. `stopped` is not used for that, because it is an explore status of its own (a failed safety check).
// With no stamped session, the agent activity becomes one unavailable `unstamped` attempt (lib/task-metrics).
// thinking_effort comes from the clipped usage's thinkingEffort when known, and is absent otherwise.
import { costRow } from '../../../../../lib/run-trace/usage/usageCost.mjs';
import { LLM_RATE_AUTHORITY } from '../../../../../lib/run-trace/metrics/rateAuthority.mjs';
import { unstampedAttempt } from '../../../../../lib/task-metrics/unstamped.mjs';
import { withThinkingEffort } from '../../../../../lib/task-metrics/thinkingEffort.mjs';

export const CONTINUED = 'continued';

const tokenTotal = t => t.input + t.output + t.cacheRead + t.cacheCreation;
const windowSeconds = s => Math.max(0, Math.round((Date.parse(s.endedAt) - Date.parse(s.startedAt)) / 1000));

/** usage ({ main, subagents }) → every priced entry. */
export const allEntries = usage => [...usage.main, ...usage.subagents.flatMap(s => s.usage ?? [])];

/** entries → the model with the most tokens, or null. */
export const topModelOf = (entries, rates = LLM_RATE_AUTHORITY) => Object.entries(costRow(entries, rates).byModel)
  .sort((a, b) => tokenTotal(b[1].tokens) - tokenTotal(a[1].tokens))[0]?.[0] ?? null;

// The coordinator's model, else the busiest subagent model.
// The model that used the most tokens in the window, else the session's own model (a window with no usage).
const sessionModelOf = (usage, rates) => topModelOf(usage.main, rates) ?? topModelOf(allEntries(usage), rates) ?? usage.sessionModel ?? null;

const attemptOf = ({ session, n, outcome, rates }) => {
  const usd = session.usage ? costRow(allEntries(session.usage), rates).usd : null;
  return withThinkingEffort({
    n, kind: 'session', started_at: session.startedAt, ended_at: session.endedAt, outcome,
    model: (session.usage && sessionModelOf(session.usage, rates)) ?? 'unknown', elapsed_seconds: windowSeconds(session),
    llm_cost_usd: usd, cost_source: usd === null ? 'unavailable' : 'transcript',
  }, session.usage?.thinkingEffort);
};

/** sessions, status (summary.json), activity (ISO times) → attempts; [] with neither a session nor activity. */
export function exploreAttemptsOf({ sessions, status, activity, rates = LLM_RATE_AUTHORITY }) {
  if (sessions.length === 0) {
    const unstamped = unstampedAttempt(activity, status);
    return unstamped ? [unstamped] : [];
  }
  const last = sessions.length - 1;
  return sessions.map((session, i) => attemptOf({ session, n: i + 1, rates, outcome: i === last ? status : CONTINUED }));
}
