// Jira feature-summary enrichment. Split out of wikiKnowledgeRetrieval.mjs to
// sit beside confluenceTitleEnrichment.mjs, because it has exactly that module's
// shape and exactly that module's bug — and keeping the two symmetrical is what
// makes the next reader trust either one.
//
// P0.b: on the 2026-07-27 pilot run this step recorded
//   jira_feature_summary / skipped / "no_summary: jira returned no summary for BCIN-8194"
// BCIN-8194 has a summary. The machine has working Jira credentials. Both were
// true, and both were destroyed by one `return null` on the fetcher's credential
// guard — the same null it returns for a genuinely summary-less issue — because
// nothing under this skill ever loaded `.env`, so all three JIRA_* values were
// `undefined`. The report then read as a fact about the ticket when it was a
// fact about the process, and the operator's own hypothesis (evidence reuse) was
// sent chasing the wrong thing.
//
// Two changes make that unrepeatable. The fetcher now returns WHICH of its six
// terminal states fired, and credentials are resolved through phase0/credentials
// so `.env` is actually read. The seven paths:
//
//   already_present     task.feature_summary was set; the fetcher is not called
//   bad_key             no usable issue key                        \
//   missing_env         JIRA_* credentials absent                   | the six
//   http_error          !res.ok, WITH the status code               | in the
//   fetch_threw         network or JSON throw                       | fetcher
//   no_summary_in_body  200 OK, no usable `summary` field          /
//   enricher_threw      anything unexpected in this module itself
import {
  JIRA_SUMMARY_OUTCOMES,
  fetchIssueSummaryOutcome,
} from '../../../../../lib/jira/issueSummaryFetcher.mjs'
import { traceOutcomeStep } from '../trace/stepTrace.mjs'
import { jiraEnv } from './credentials.mjs'

export const JIRA_SUMMARY_STEP = 'jira_feature_summary'

/** The one outcome the fetcher structurally cannot report, plus this module's own. */
export const JIRA_ENRICHMENT_OUTCOMES = Object.freeze({
  ALREADY_PRESENT: 'already_present',
  ENRICHER_THREW: 'enricher_threw',
})

// Only ONE legitimate absence, where the confluence sibling has four. That
// asymmetry is the finding, not an inconsistency:
//
//   - `missing_env` is FAILED here and, since this change, in the confluence
//     enricher too. It is the operator's explicit ruling — a preflight skipped
//     for absent credentials is an error. It is never a property of the ticket,
//     always a property of the machine, and it is silently fixable, which is
//     exactly the class of thing a report must not swallow.
//   - `no_summary_in_body` is FAILED for the same reason the confluence
//     sibling's `no_title_in_body` is: summary is a mandatory Jira field, so a
//     200 that carries none means we asked and got back something unusable.
//   - `bad_key` is FAILED where confluence's `no_page_id` is skipped, because
//     the two are not analogous. A tinyui seed url is a documented, expected
//     state of a lightly-seeded run; the feature id is the run's own key and is
//     never legitimately unusable.
const SKIPPED_OUTCOMES = new Set([
  JIRA_ENRICHMENT_OUTCOMES.ALREADY_PRESENT,
])

const FAILED_OUTCOMES = new Set([
  JIRA_SUMMARY_OUTCOMES.BAD_KEY,
  JIRA_SUMMARY_OUTCOMES.MISSING_ENV,
  JIRA_SUMMARY_OUTCOMES.HTTP_ERROR,
  JIRA_SUMMARY_OUTCOMES.FETCH_THREW,
  JIRA_SUMMARY_OUTCOMES.NO_SUMMARY_IN_BODY,
  JIRA_ENRICHMENT_OUTCOMES.ENRICHER_THREW,
])

/**
 * PURE: `{ outcome, reason }` -> the `{ status, reason }` verdict traceStep
 * wants. The outcome CODE leads the reason text so errorAnalysis can group by
 * path without re-parsing prose.
 *
 * An unrecognized code is `failed`, never `ok`: a new terminal state that nobody
 * classified is a real instrumentation gap, and defaulting it to ok would
 * reintroduce exactly the silence this module removes.
 */
export function classifyJiraSummaryOutcome({ outcome, reason } = {}) {
  const detail = `${outcome}: ${reason}`
  if (outcome === JIRA_SUMMARY_OUTCOMES.OK) return { status: 'ok', reason: detail }
  if (SKIPPED_OUTCOMES.has(outcome)) return { status: 'skipped', reason: detail }
  if (FAILED_OUTCOMES.has(outcome)) return { status: 'failed', reason: detail }
  return { status: 'failed', reason: `unclassified outcome ${detail}` }
}

const skip = (outcome, reason) => ({ summary: null, outcome, reason, status: null })

// Catching INSIDE the traced call turns the throw into a seventh outcome VALUE,
// so the path produces exactly one step record carrying this module's own code —
// where letting it escape to traceStep would record the writer's generic error
// text and lose the distinction between "the enricher broke" and "the fetch
// failed". It is also what keeps this function's never-throws contract intact.
async function resolveOutcome(task, featureId, credentials) {
  try {
    if (task.feature_summary) {
      return skip(JIRA_ENRICHMENT_OUTCOMES.ALREADY_PRESENT,
        'task.feature_summary was already set; jira was not called')
    }
    const outcome = await fetchIssueSummaryOutcome(featureId, credentials)
    if (outcome.summary) {
      task.feature_summary = outcome.summary
      console.log(`[wiki] Enriched query: jira summary loaded (${outcome.summary.length} chars)`)
    }
    return outcome
  } catch (error) {
    const detail = error instanceof Error ? `${error.name}: ${error.message}` : String(error)
    return skip(JIRA_ENRICHMENT_OUTCOMES.ENRICHER_THREW, `enrichment threw: ${detail}`)
  }
}

/**
 * Enrich query texts with a human-readable jira summary. Non-fatal — never
 * throws, and sets `task.feature_summary` only on a real summary.
 *
 * `credentials` is injected rather than read here so this stays testable
 * without a `.env` on the box; the default resolves through the phase-0 edge.
 */
export async function enrichFeatureSummaryFromJira(task, featureId, runDir, { credentials } = {}) {
  const resolved = credentials ?? jiraEnv()
  try {
    await traceOutcomeStep(runDir, {
      phaseId: 'phase0',
      name: JIRA_SUMMARY_STEP,
      classify: classifyJiraSummaryOutcome,
    }, () => resolveOutcome(task, featureId, resolved))
  } catch {
    // The trace channel itself. appendTrace already printed WARN [run-trace]
    // and set the sticky flag in run.json, so this is not a new silence — and
    // this function's contract is never-throws, which must not depend on
    // another module keeping its own.
  }
}
