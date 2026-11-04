'use strict'
{
// M3: every gap, exclusion and source-run code the page can show, in plain words. An unknown code stays visible.
const RTT_EVENT = {
  'verification-event-time-missing': 'No usable verification time: no comment or label change could be chosen as the moment the fix was verified.',
  'comments-truncated': 'Not every comment on the issue was read, so a later verification could be missing.',
  'verification-label-conflict': 'The issue carries more than one ai-verify outcome label, so its outcome is ambiguous.',
  'verification-temporal-disagreement': 'A verification comment at the same time or later disagrees with the chosen outcome.',
  'verification-latest-tie': 'Two verification comments have the same time, so neither can be chosen as the latest.',
  'verification-comment-edited': 'The chosen verification comment was edited after it was posted, so its time is not trusted.',
  'verification-comment-identity-unproven': 'The chosen comment has no valid Jira comment ID.',
  'verification-after-observation': 'The verification time is later than the moment the issue was read, which cannot be right.',
  'verification-labels-malformed': 'Jira returned the issue labels in an unexpected shape.',
  'verification-outcome-unsupported': 'The verification line names an outcome the parser does not support.',
  'legacy-copy-outcome-conflict': 'An older daily-report copy of this issue records a different outcome than Jira does.',
  'immutable-identity-unproven': 'The Jira issue ID behind this record could not be proved, so it cannot be matched to a Jira event.',
}
const SOURCE = {
  'current-state-only': 'Only current labels are read: an issue whose label was later removed is not counted.',
  'permission-population-unproven': 'A complete read covers only the issues this account can see; it does not prove nothing else exists.',
  'historical-permission-population-unproven': 'A complete read covers only the issues this account can see; it does not prove nothing else exists.',
  'historical-population-unproven': 'No source proves the full historical population, so totals are what was found, not a proved census.',
  'current-selector-only': 'RCA candidates are the issues that match the selector today; past stage work is not recorded.',
  'current-snapshot-only': 'This file is one snapshot of current membership; it cannot show who was a member earlier.',
  'selector-incomplete': 'The RCA candidate query did not finish, so some candidates may be missing.',
  'prior-query-incomparable': 'The previous snapshot used a different query, so the two cannot be compared.',
  'members-quarantined': 'Some returned items had an invalid shape and were set aside; they are not counted.',
  'candidate-verdict-unknown': 'A feature candidate has no verdict recorded yet; labels alone do not make one.',
  'run-link-unresolved': 'A feature run could not be linked to its test plan.',
  'legacy-report-items-unavailable': 'This legacy daily report lists no individual items, so it adds no records.',
  'retest-dossiers-not-in-audit': 'Retest dossiers are not linked in this audit file yet.',
  'conflicting-summary-authority': 'Two summaries disagree and none is marked preferred, so neither is used.',
  'date-precision': 'Only a date is recorded (no time of day), so the Shanghai day may be uncertain.',
  'missing-event-time': 'The item has no event time, so it cannot be placed on a day.',
  'matches-automation-pr-query': 'Listed because it matches the automation-PR GitHub query, not because an owner confirmed it.',
  'unrecorded-rca-stages': 'No installed source records RCA stage events.',
  'source-contract-unavailable': 'No installed source produces this metric yet.',
  'search-cap': 'GitHub search returns at most 1,000 results and more exist, so some PRs were not listed.',
  'page-ended-early': 'A results page ended before the reported total was reached.',
  unknown: 'Not recorded.',
}
const RUN = {
  RTT_SEARCH_INCOMPLETE: 'At least one RTT Jira query did not finish, so issues may be missing.',
  RTT_ENRICHMENT_INCOMPLETE: 'The search finished, but some issues’ comments or changelog could not be read in full.',
  RTT_UNAVAILABLE: 'Jira credentials for RTT are not configured on this Mac.',
  RTT_SCOPE_CHANGED: 'The RTT query definition changed since this attempt was captured, so it cannot be retried as-is; start a new Sync.',
  RCA_SELECTOR_INCOMPLETE: 'The RCA candidate query did not finish.',
  RCA_UNAVAILABLE: 'Jira reads for RCA candidates are not configured on this Mac.',
  GITHUB_SCOPE_CHANGED: 'The GitHub query or ledger changed since this attempt was captured; start a new Sync.',
  ATTRIBUTION_SCOPE_CHANGED: 'The attribution query or ledger changed since this attempt was captured; start a new Sync.',
  NO_USABLE_RECORDS: 'The read finished but produced no records that can be counted.',
  MEMBERS_QUARANTINED: 'Some returned items had an invalid shape and were set aside; the rest were saved.',
  NEWER_SOURCE_ATTEMPT: 'A later Sync read this source again; that newer result is used instead.',
  LOCAL_READ_FAILED: 'The retained file or one of its dependencies could not be read.',
  SOURCE_ID_CONFLICT: 'A different file is already saved under this source ID, so this read was not saved.',
  RECEIPT_NOT_SAVED: 'The read ran but its result could not be saved; restart the server and retry.',
  EXECUTOR_INTERRUPTED: 'The server stopped while this source was being read; retry it.',
  FEATURE_RUNS_QUALIFIED: 'Some feature runs were skipped; the receipt lists which and why.',
  READ_FAILURE: 'The request failed without an HTTP status, usually a network error or a timeout.',
  READ_DENIED: 'The provider refused the request (HTTP 401 or 403).',
  INVALID_ISSUE_SHAPE: 'Jira returned an issue without a valid key; it was set aside.',
  INVALID_OR_DUPLICATE_PR_NUMBER: 'GitHub returned a PR with an invalid or repeated number; it was set aside.',
  QUERY_INCOMPLETE: 'A query did not finish.',
  ATTRIBUTION_HISTORY_MISSING: 'The owner-answer ledger for this attribution family has not been created yet.',
  ATTRIBUTION_SOURCE_PARTIAL: 'One of the attribution Jira queries did not finish.',
  ATTRIBUTION_UNJOINED_ANSWER: 'An owner answer names an issue this read did not list, so the answer cannot be counted.',
  PR_SOURCE_LEDGER_UNAVAILABLE: 'The progress ledger that holds owner PR confirmations is not configured.',
  PR_DETAIL_UNAVAILABLE: 'The PR’s detail could not be read from GitHub; the last good copy is used if there is one.',
  PR_CONFIRMATION_RECORD_MISSING: 'The owner confirmation named for this PR could not be found in the ledger.',
}
const STATE = {
  VERIFICATION_TIME_MISSING: 'No authoritative verification time is recorded, so the record cannot be placed on a day.',
  EVENT_TIME_MISSING: 'No authoritative event time is recorded, so the record cannot be placed on a day.',
  IMMUTABLE_IDENTITY_MISSING: 'The record has no proved provider ID, so it could be a duplicate and is not counted.',
  LEGACY_VERIFICATION_PROOF_UNPROVEN: 'This legacy copy has no proof of its own; it counts only through the matching Jira event.',
  COVERAGE_UNPROVEN: 'No read proves this day is complete, so its total may be short.',
  CURRENT_LABEL_READ_COMPLETE: 'A complete current-label Jira read covers this day.',
  SYNCED_THROUGH: 'The latest complete Jira read covers this day up to its read time; Sync again for the rest.',
  NOT_SYNCED: 'No complete Jira read covers this day yet; Sync this range.',
  ZERO_DENOMINATOR: 'Coverage is complete, but nothing is in the denominator, so there is no rate.',
  FEATURE_UNCONFIGURED: 'QA_PLANS_ROOT is not set, so feature runs cannot be read.',
  FEATURE_READ_ONLY: 'Feature Run / Summary is read-only here; it is counted by its own run start.',
  RCA_MEMBERSHIP_ONLY: 'RCA membership is a current list, not stage activity; it has no correctable value.',
  RCA_STAGE_SOURCE_NOT_INSTALLED: 'No source records RCA stage events yet.',
  SCRIPT_PRODUCER_NOT_INSTALLED: 'No producer for Script fix outcomes is installed yet.',
  ELIGIBLE: 'Eligible: the record has a proved identity and event time.',
}
const SELECTION = {
  selected: 'Counted: the latest proved verification for this issue in the range.',
  superseded: 'Not counted: a later verification of the same issue replaces it.',
  'identity-unproven': 'Not counted: the record could not be tied to one Jira issue.',
  'latest-verification-unproven': 'Not counted: the issue’s latest verification could not be proved, so no earlier one stands in for it.',
  'outside-range': 'Not counted here: its verification time falls outside the selected range.',
}
const ALL = { ...SOURCE, ...RTT_EVENT, ...RUN, ...STATE }

const meaning = code => Object.hasOwn(ALL, code) ? ALL[code] : `${code} — no plain-English description is recorded for this code yet.`
const selection = state => Object.hasOwn(SELECTION, state) ? SELECTION[state] : `Not counted: ${state}.`
function describe(item) {
  if (item?.code === 'QUERY_INCOMPLETE') {
    const error = item.error ? ` · ${item.error}: ${meaning(item.error)}` : ''
    return `Query ${item.sourceId} did not finish (${item.status}${error}).`
  }
  return `${item?.count > 1 ? `${item.count} × ` : ''}${meaning(item?.code)}`
}

globalThis.qaTraceGlossary = { meaning, selection, describe }
}
