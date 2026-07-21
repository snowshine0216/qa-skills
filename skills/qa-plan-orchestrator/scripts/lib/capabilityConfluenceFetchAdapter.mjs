// Confluence attempt adapter, split out of capabilityFetchRunner.mjs (Batch 2
// decomposition). Full-text CQL search -> empty / single-hit export /
// ambiguous-with-optional-summarizer (the ambiguous path is
// capabilityConfluenceSummaryResolver.mjs; the export mechanics shared by
// both the single-hit and ambiguous paths are
// capabilityConfluencePageExport.mjs).
import { classifyConfluenceFind, buildCapabilitySearchCql } from './capabilityConfluenceQuery.mjs'
import { makeAttempt } from './capabilityFetchHelpers.mjs'
import { exportConfluencePage } from './capabilityConfluencePageExport.mjs'
import { resolveAmbiguousConfluenceHits } from './capabilityConfluenceSummaryResolver.mjs'

const CONFLUENCE_SEARCH_LIMIT = 25

// I/O edge: one Confluence CQL search. Returns {ok, rows} and NEVER throws —
// a config-less, unreachable, or malformed response is an `error` attempt,
// not a crash of the whole lane.
//
// `config` is the gate, and it is pure DATA supplied by the caller: this
// module resolves nothing, so with no config there is no search. `fetchImpl`
// is a test seam, not the gate — it falls through to read-client's own
// `fetchImpl = fetch` default when absent, exactly like fetchAllowlistedArtifact
// does for the HTTP leg. The failure branches are DISCRIMINATED rather than
// collapsed: `no-config` (the gate declined) is a different operator action
// from `transport` (the call was issued and failed), and a `transport` with
// an http_status of 401 is a different action again from one with no status.
async function searchConfluenceRows({ searchPages, config, cql, fetchImpl, timeoutMs }) {
  if (!config) return { ok: false, rows: [], reason: 'no-config', httpStatus: null }
  try {
    const { rows } = await searchPages({
      config, cql, limit: CONFLUENCE_SEARCH_LIMIT, fetchImpl, signal: AbortSignal.timeout(timeoutMs),
    })
    return { ok: true, rows: rows || [], reason: null, httpStatus: null }
  } catch (error) {
    return { ok: false, rows: [], reason: 'transport', httpStatus: extractHttpStatus(error) }
  }
}

// Pure: the read client surfaces an HTTP status only inside its thrown
// message ("Confluence request failed: 401 Unauthorized (<redacted url>)",
// lib/confluence/read-client.mjs:62) — the Error carries no `status`
// property. Any message that does not match yields null, so the receipt
// loses detail but never states something false.
function extractHttpStatus(error) {
  const match = /Confluence request failed: (\d{3})\b/.exec(String(error?.message ?? ''))
  return match ? Number(match[1]) : null
}

// I/O edge: Confluence full-text CQL search -> (unique id only) export. Two
// attempts on a unique-id path, one attempt (search only) otherwise. `argv`
// stays a truthful, descriptive receipt of what ran — there is no literal
// subprocess for the search leg, and the receipt never claims otherwise.
export async function runConfluenceAdapter({
  reference, execFile, confluenceBin, confluenceConfig, searchPages, fetchImpl, summarize,
  fetchRoot, timeoutMs, now, nextAttemptId,
}) {
  const cql = buildCapabilitySearchCql(reference)
  const searchArgv = ['searchPages', '--cql', cql, '--limit', String(CONFLUENCE_SEARCH_LIMIT)]
  const startedSearch = now()
  const search = await searchConfluenceRows({ searchPages, config: confluenceConfig, cql, fetchImpl, timeoutMs })
  const finishedSearch = now()
  const searchAttemptId = nextAttemptId()
  const mkSearch = ({ status, reason = null, candidateIds = [] }) => makeAttempt({
    attempt_id: searchAttemptId, tool: 'confluence-search', argv: searchArgv,
    started_at: startedSearch, finished_at: finishedSearch,
    exit_code: search.ok ? 0 : null, status, reason, http_status: search.httpStatus ?? null,
    candidate_page_ids: candidateIds, query_or_url: reference,
  })

  if (!search.ok) return [mkSearch({ status: 'error', reason: search.reason })]

  const find = classifyConfluenceFind(search.rows)
  // `empty` carries no reason — the wiki simply has no such page.
  if (find.status === 'empty') return [mkSearch({ status: 'empty' })]

  if (find.status === 'single') {
    const exportResult = await exportConfluencePage({
      pageId: find.pageId, tool: 'confluence-export', execFile, confluenceBin, fetchRoot, timeoutMs, now, nextAttemptId,
    })
    return [mkSearch({ status: 'ok' }), exportResult.attempt]
  }

  return resolveAmbiguousConfluenceHits({ reference, find, summarize, execFile, confluenceBin, fetchRoot, timeoutMs, now, nextAttemptId, mkSearch })
}
