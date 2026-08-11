const SHA = /^[0-9a-f]{64}$/
const freeze = value => Object.freeze(structuredClone(value))
const fail = message => { throw new Error(`CAMPAIGN_CAPTURE: GitHub ${message}`) }
const terminal = new Set(['zero_matches', 'matched', 'complete'])

export const renderGithubEligibleCapture = payload => {
  const eligible = payload?.eligible_issue_keys ?? payload?.eligible_jira_keys
  if (!Array.isArray(eligible) || new Set(eligible).size !== eligible.length || !Array.isArray(payload?.search_ledger) || !Array.isArray(payload?.included_ledger) || !Array.isArray(payload?.excluded_ledger)) fail('eligible keys and all ledgers are required')
  const rows = payload.search_ledger
  if (rows.length !== eligible.length || new Set(rows.map(row => row?.issue_key)).size !== rows.length || [...rows.map(row => row?.issue_key)].sort().join(',') !== [...eligible].sort().join(',')) fail('requires exactly one terminal search row per eligible Jira key')
  if (rows.some(row => !terminal.has(row?.status) || !Array.isArray(row.matches))) fail('search rows must have terminal status and match arrays')
  if (payload.included_ledger.some(row => !row?.issue_key || !(Number.isInteger(row?.pr_number) || typeof row?.pr_number === 'string') || !row?.metadata || typeof row.metadata !== 'object' || !SHA.test(row?.diff_sha256 ?? ''))) fail('included PR metadata and diff digest are required')
  if (payload.excluded_ledger.some(row => !(row?.candidate_id ?? row?.pr_number) || typeof row?.disposition !== 'string' || !row.disposition || typeof row?.reason !== 'string' || !row.reason)) fail('excluded ledger requires deterministic dispositions')
  // Adapter records identify a discovered PR as `owner/repo#number`, while
  // the legacy relay schema used the bare PR number.  Treat either explicit
  // identifier as a deterministic disposition without rewriting the frozen
  // provider bytes.
  const identities = row => [row?.id, row?.candidate_id, row?.pr_number].filter(value => value != null).map(String)
  const decided = new Set([...payload.included_ledger, ...payload.excluded_ledger].flatMap(identities))
  if (rows.flatMap(row => row.matches).some(candidate => !decided.has(String(candidate)))) fail('every searched candidate requires an included or excluded disposition')
  return freeze({ ...payload, eligible_issue_keys: [...eligible].sort(), search_ledger: [...rows].sort((left, right) => left.issue_key.localeCompare(right.issue_key)) })
}
