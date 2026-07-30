// Confluence page-title enrichment, and the S4 acceptance criterion: after a
// phase0 run, `trace.jsonl` must state WHICH path produced a null
// confluence_page_title.
//
// Split out of wikiKnowledgeRetrieval.mjs because the answer needs six paths,
// not the four the plan lists — and the sixth is here, not in the fetcher:
//
//   already_present   the field was already set; the fetcher is not called
//   no_seed_url       task.seed_confluence_url is absent; NEVER CALLED  <-- (6)
//   no_page_id        tinyui or non-Confluence url                     \
//   missing_env       CONFLUENCE_* credentials absent                   | the
//   http_error        !res.ok, WITH the status code                     | five
//   fetch_threw       network or JSON throw                             | in the
//   no_title_in_body  200 OK, no usable `title` field                  /  fetcher
//   enricher_threw    anything unexpected in this module itself
//
// Instrumenting the fetcher alone cannot satisfy the acceptance criterion.
// BCIN-8194's confluence_page_title is absent, and "no seed url was ever
// supplied" is a completely plausible answer that five perfect fetcher records
// would still render as silence.
//
// runDir is threaded in (the second fork of plan step S4): neither the fetcher
// nor the old private enricher had one, and a step record with no run dir is
// not written at all. retrieveWikiKnowledge has it and passes it down, so the
// trace write lands where the run is, and the fetcher stays a pure-ish
// request/response function with no tracing dependency of its own.
import {
  CONFLUENCE_TITLE_OUTCOMES,
  fetchConfluencePageTitleOutcome,
} from '../artifact/confluenceTitleFetcher.mjs'
import { traceOutcomeStep } from '../trace/stepTrace.mjs'
import { confluenceEnv } from './credentials.mjs'

export const CONFLUENCE_TITLE_STEP = 'confluence_page_title'

/** The two outcomes the fetcher structurally cannot report, plus this module's own. */
export const ENRICHMENT_OUTCOMES = Object.freeze({
  ALREADY_PRESENT: 'already_present',
  NO_SEED_URL: 'no_seed_url',
  ENRICHER_THREW: 'enricher_threw',
})

// Legitimate absence vs. something going wrong. Not every unfilled field is a
// failure, and a status:"failed" record on a legitimate absence libels the
// pipeline exactly as badly as silence hides a real failure. A tinyui seed url
// is a documented, expected state of a lightly-seeded run; an HTTP error, a
// throw, and a 200 with no title all mean we asked and did not get an answer we
// could use.
//
// MISSING_ENV MOVED HERE (from skipped) on the operator's explicit ruling after
// the 2026-07-27 pilot: a preflight skipped for absent credentials IS an error.
// The original reasoning — that unset credentials are an expected state of an
// offline run — did not survive contact with what actually happened. Phase 0
// reported `missing_env` and painted the card green while phase 1, in the SAME
// run, read the design page successfully; the credentials were there all along
// and only phase 0 could not see them, because it never consulted the CLI
// profile that `resolveConfluenceReadConfig` falls back to. A benign-looking
// skip is exactly how that stayed invisible for a whole pilot. It is never a
// property of the ticket, always a property of the machine, and it is silently
// fixable — the class of thing a report must refuse to swallow.
const SKIPPED_OUTCOMES = new Set([
  ENRICHMENT_OUTCOMES.ALREADY_PRESENT,
  ENRICHMENT_OUTCOMES.NO_SEED_URL,
  CONFLUENCE_TITLE_OUTCOMES.NO_PAGE_ID,
])

const FAILED_OUTCOMES = new Set([
  CONFLUENCE_TITLE_OUTCOMES.MISSING_ENV,
  CONFLUENCE_TITLE_OUTCOMES.HTTP_ERROR,
  CONFLUENCE_TITLE_OUTCOMES.FETCH_THREW,
  CONFLUENCE_TITLE_OUTCOMES.NO_TITLE_IN_BODY,
  ENRICHMENT_OUTCOMES.ENRICHER_THREW,
])

/**
 * PURE: `{ outcome, reason }` -> the `{ status, reason }` verdict traceStep
 * wants. The outcome CODE is kept in the reason text so a reader (and the S6
 * reducer) can group by path without re-parsing prose.
 *
 * An unrecognized code is `failed`, never `ok`: a new terminal state that
 * nobody classified is a real instrumentation gap, and defaulting it to ok
 * would reintroduce exactly the silence this module removes.
 */
export function classifyConfluenceTitleOutcome({ outcome, reason } = {}) {
  const detail = `${outcome}: ${reason}`
  if (outcome === CONFLUENCE_TITLE_OUTCOMES.OK) return { status: 'ok', reason: detail }
  if (SKIPPED_OUTCOMES.has(outcome)) return { status: 'skipped', reason: detail }
  if (FAILED_OUTCOMES.has(outcome)) return { status: 'failed', reason: detail }
  return { status: 'failed', reason: `unclassified outcome ${detail}` }
}

const skip = (outcome, reason) => ({ title: null, outcome, reason, status: null })

// The two early returns, as VALUES. The old code returned void from here, so
// the fetcher was never called and nothing was ever recorded.
function preflight(task) {
  if (task.confluence_page_title) {
    return skip(ENRICHMENT_OUTCOMES.ALREADY_PRESENT,
      'task.confluence_page_title was already set; the fetcher was not called')
  }
  if (!task.seed_confluence_url) {
    return skip(ENRICHMENT_OUTCOMES.NO_SEED_URL,
      'task.seed_confluence_url is absent, so the fetcher was never called')
  }
  return null
}

// The old `catch { /* non-fatal */ }`, converted rather than wrapped. Catching
// INSIDE the traced call turns the throw into an eighth outcome VALUE, so the
// path produces exactly one step record carrying this module's own code —
// where letting it escape to traceStep would record the writer's generic error
// text and lose the distinction between "the enricher broke" and "the fetch
// failed". It is also what keeps this function's never-throws contract intact.
async function resolveOutcome(task, credentials) {
  try {
    const preflighted = preflight(task)
    if (preflighted) return preflighted

    const outcome = await fetchConfluencePageTitleOutcome(task.seed_confluence_url, credentials)
    if (outcome.title) {
      task.confluence_page_title = outcome.title
      console.log(`[wiki] Enriched query: confluence title loaded ("${outcome.title}")`)
    }
    return outcome
  } catch (error) {
    const detail = error instanceof Error ? `${error.name}: ${error.message}` : String(error)
    return skip(ENRICHMENT_OUTCOMES.ENRICHER_THREW, `enrichment threw: ${detail}`)
  }
}

/**
 * Enrich query texts with the seeded confluence page's title. Non-fatal —
 * never throws, and sets `task.confluence_page_title` only on a real title.
 *
 * `credentials` is injected rather than read here so this stays testable
 * without a `.env` or a CLI profile on the box; the default resolves through the
 * phase-0 edge, which is what finally lets phase 0 see the same credentials
 * phase 1 has always used.
 */
export async function enrichConfluencePageTitle(task, runDir, { credentials } = {}) {
  const resolved = credentials ?? confluenceEnv()
  try {
    await traceOutcomeStep(runDir, {
      phaseId: 'phase0',
      name: CONFLUENCE_TITLE_STEP,
      classify: classifyConfluenceTitleOutcome,
    }, () => resolveOutcome(task, resolved))
  } catch {
    // The trace channel itself. appendTrace already printed WARN [run-trace]
    // and set the sticky flag in run.json, so this is not a new silence — and
    // this function's contract is never-throws, which must not depend on
    // another module keeping its own.
  }
}
