import { CUSTOMER_DEFECT_TRIAGE_OUTPUT_ROOT } from '../runtime/canonicalRoot.mjs'

export const CANONICAL_ROOT = CUSTOMER_DEFECT_TRIAGE_OUTPUT_ROOT
export const e2Relative = (version = 'v2') => `gates/stage-2/attempts/${version}/real/E2`
export const E2_RELATIVE = e2Relative()
export const ARTIFACT_NAMES = Object.freeze(['manifest.json', 'dispatch-receipt.json', 'validated-result.json', 'resume-receipt.json', 'trace-join.json', 'cost-join.json', 'journal-join.json', 'sanitization-result.json'])
export const ARTIFACT_IDS = Object.freeze(['manifest', 'receipt', 'result', 'resume', 'trace', 'cost', 'journal', 'sanitization'])
export const ALL_NAMES = Object.freeze([...ARTIFACT_NAMES, 'verification.json', 'approval.json'])
export const PROVIDER = 'codex'
export const MODEL = 'gpt-5.6-terra'
export const REASONING = 'medium'
export const SOURCE_RELATIVE = 'gates/stage-1/eyeball/E1/reconciliation.json'
export const factsRelative = (version = 'v2') => `gates/stage-2/attempts/${version}/automated/A2/comment-author-facts.json`
export const FACTS_RELATIVE = factsRelative()
export const APPROVED_A2_ANCHOR = Object.freeze({
  reconciliationSha256: '86bc7c5b561f85a8eeb2f42bfadbfd04c8af55c6d54643d313c91397adb7534d',
  sourceSetSha256: '40345dbc06ad5f84c3949d9a3ecbf91ba960b346ae2be9d0065cbb89d1d3cf6c',
  acceptanceSourceRecordSha256: '49768d58dd926f9f2dfa3115c0c13a05db6c8817ce29402128a8549c21dc2283',
  sourceCount: 33,
  cutoff: '2026-08-10T01:33:05.412Z',
})
