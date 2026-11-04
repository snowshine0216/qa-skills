import { describe, expect, it } from 'vitest'
import { readFileSync } from 'node:fs'
import { JSDOM } from 'jsdom'

const asset = name => readFileSync(new URL(`../../../lib/dashboard/assets/${name}`, import.meta.url), 'utf8')
function glossary() {
  const dom = new JSDOM('<!doctype html><body></body>', { runScripts: 'outside-only' })
  dom.window.eval(asset('trace/glossary.js'))
  return dom.window.qaTraceGlossary
}

// Every code that reaches the page on the 2026-11-04 live copy (calendar, records, sync attempts), every RTT event
// qualification the parser can emit, every source-run reason, and the trace's own codes.
const LIVE = ['ATTRIBUTION_HISTORY_MISSING', 'ATTRIBUTION_SOURCE_PARTIAL', 'ATTRIBUTION_UNJOINED_ANSWER', 'COVERAGE_UNPROVEN',
  'CURRENT_LABEL_READ_COMPLETE', 'EVENT_TIME_MISSING', 'FEATURE_READ_ONLY', 'FEATURE_UNCONFIGURED', 'IMMUTABLE_IDENTITY_MISSING',
  'LEGACY_VERIFICATION_PROOF_UNPROVEN', 'NEWER_SOURCE_ATTEMPT', 'NO_USABLE_RECORDS', 'PR_SOURCE_LEDGER_UNAVAILABLE', 'RCA_MEMBERSHIP_ONLY',
  'RCA_SELECTOR_INCOMPLETE', 'RCA_STAGE_SOURCE_NOT_INSTALLED', 'RCA_UNAVAILABLE', 'RTT_SEARCH_INCOMPLETE', 'RTT_UNAVAILABLE',
  'SCRIPT_PRODUCER_NOT_INSTALLED', 'SYNCED_THROUGH', 'VERIFICATION_TIME_MISSING', 'ZERO_DENOMINATOR', 'candidate-verdict-unknown',
  'conflicting-summary-authority', 'current-selector-only', 'current-snapshot-only', 'current-state-only', 'date-precision',
  'historical-permission-population-unproven', 'historical-population-unproven', 'legacy-report-items-unavailable',
  'matches-automation-pr-query', 'missing-event-time', 'permission-population-unproven', 'prior-query-incomparable',
  'retest-dossiers-not-in-audit', 'run-link-unresolved', 'selector-incomplete', 'source-contract-unavailable',
  'unrecorded-rca-stages', 'verification-event-time-missing']
const RTT_EVENT = ['comments-truncated', 'verification-label-conflict', 'verification-temporal-disagreement', 'verification-latest-tie',
  'verification-comment-edited', 'verification-comment-identity-unproven', 'verification-after-observation',
  'verification-labels-malformed', 'verification-outcome-unsupported', 'legacy-copy-outcome-conflict', 'immutable-identity-unproven']
const RUN = ['RTT_ENRICHMENT_INCOMPLETE', 'MEMBERS_QUARANTINED', 'members-quarantined', 'LOCAL_READ_FAILED', 'SOURCE_ID_CONFLICT',
  'RECEIPT_NOT_SAVED', 'EXECUTOR_INTERRUPTED', 'RTT_SCOPE_CHANGED', 'GITHUB_SCOPE_CHANGED', 'ATTRIBUTION_SCOPE_CHANGED',
  'PR_DETAIL_UNAVAILABLE', 'PR_CONFIRMATION_RECORD_MISSING', 'search-cap', 'page-ended-early', 'READ_FAILURE', 'QUERY_INCOMPLETE',
  'FEATURE_RUNS_QUALIFIED', 'INVALID_ISSUE_SHAPE', 'INVALID_OR_DUPLICATE_PR_NUMBER']
const SELECTIONS = ['selected', 'superseded', 'identity-unproven', 'latest-verification-unproven', 'outside-range']

describe('qaTraceGlossary', () => {
  it.each([...LIVE, ...RTT_EVENT, ...RUN])('explains %s in plain words', code => {
    const meaning = glossary().meaning(code)
    expect(meaning).toMatch(/^[A-Z]/)
    expect(meaning).not.toContain(code)
    expect(meaning).not.toMatch(/No plain-English/)
  })

  it.each(SELECTIONS)('explains the RTT selection %s', state => {
    expect(glossary().selection(state)).toMatch(/^[A-Z]/)
  })

  it('keeps an unknown code visible instead of hiding it', () => {
    expect(glossary().meaning('NEW_CODE_X')).toBe('NEW_CODE_X — no plain-English description is recorded for this code yet.')
  })

  it('describes an incomplete query with its status and error', () => {
    expect(glossary().describe({ code: 'QUERY_INCOMPLETE', sourceId: 'ai-verify-pass', status: 'failed', error: 'READ_FAILURE' }))
      .toBe('Query ai-verify-pass did not finish (failed · READ_FAILURE: The request failed without an HTTP status, usually a network error or a timeout.).')
  })

  it('adds a count when a gap applies to several items', () => {
    expect(glossary().describe({ code: 'verification-event-time-missing', count: 3 })).toMatch(/^3 × No usable verification time/)
    expect(glossary().describe({ code: 'current-state-only', count: 1 })).toMatch(/^Only current labels/)
  })
})
