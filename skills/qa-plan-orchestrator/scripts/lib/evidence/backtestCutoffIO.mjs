// The I/O edge for the backtest cutoff. The classification is pure and lives
// in evidence/backtestCutoff.mjs.
//
// Why the tree is fetched from Jira rather than read out of the phase-1
// artifact: the GitHub leg's prompt is built BEFORE any phase-1 agent runs
// (phase1RequestBuilders builds every prompt up front), so on a first run
// `jira_related_issues_<KEY>.md` does not exist yet and its inventory cannot be
// the source of the exclusion. Worse, the github prompt orders the agent to
// read that inventory itself and treat the dispatch list as "the floor, not the
// ceiling" — so an exclusion the orchestrator cannot state as a literal is an
// exclusion the agent will happily undo. The orchestrator therefore resolves
// the tree itself, deterministically, and names the excluded keys in both
// prompts.
//
// Never throws. Every failure comes back as a `failures[]` row and drops the
// status to `failed`, which the caller reports loudly. The one outcome this
// module must never produce is an empty exclusion set that reads like "there
// was nothing to exclude".
import { mkdir, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { classifyTreeByCutoff, excludedKeysOf, parseAsOf, renderExclusionTable } from './backtestCutoff.mjs'
import { resolveBacktestMode } from './backtestCutoffEnv.mjs'
import { commentTruncationFailures, evidenceRowsFromIssues } from './jiraEvidenceRows.mjs'

const JIRA_KEY = /^[A-Z][A-Z0-9]{1,9}-\d+$/
const MAX_RESULTS = 200

const describeError = (error) =>
  error instanceof Error ? `${error.name}: ${error.message}` : `non-Error thrown: ${String(error)}`

const missingCredentials = (config) =>
  ['baseUrl', 'email', 'token'].filter((name) => !config?.[name])

/**
 * Pure: the JQL that reaches the whole tree.
 *
 * BOTH reach paths are required. BCIN-9138 and BCIN-9165 attach through the
 * PARENT field, and `linkedIssues(BCIN-8194)` returns only DOC-832 — a query
 * built on either clause alone misses real post-release members.
 *
 * Keys are validated, never interpolated on trust: a caller-supplied string is
 * about to become part of a query, and a malformed one must fail here rather
 * than widen the search.
 */
export function buildTreeJql(featureId, extraKeys = []) {
  const feature = String(featureId ?? '').trim().toUpperCase()
  if (!JIRA_KEY.test(feature)) throw new Error(`not a Jira issue key: "${featureId}"`)
  const extras = [...new Set((extraKeys ?? [])
    .map((key) => String(key ?? '').replace(/`/g, '').trim().toUpperCase())
    .filter((key) => JIRA_KEY.test(key) && key !== feature))]
  const clauses = [
    `key = ${feature}`,
    `parent = ${feature}`,
    `issue in linkedIssues(${feature})`,
    ...(extras.length > 0 ? [`key in (${extras.join(',')})`] : []),
  ]
  return clauses.join(' OR ')
}

const treeUrl = (config, jql) =>
  `${String(config.baseUrl).replace(/\/+$/, '')}/rest/api/3/search/jql`
  + `?jql=${encodeURIComponent(jql)}`
  + `&fields=${encodeURIComponent('created,updated,issuetype,description,comment')}`
  + `&maxResults=${MAX_RESULTS}`

const memberOf = (issue) => ({
  key: String(issue?.key ?? '').trim().toUpperCase(),
  type: issue?.fields?.issuetype?.name ?? null,
  created: issue?.fields?.created ?? null,
})

/**
 * I/O: every member of the feature's tree, with its issue type and creation
 * date. Never throws — failures are returned.
 */
export async function fetchTreeMembers({ featureId, extraKeys = [], config, fetchImpl = fetch }) {
  const absent = missingCredentials(config)
  if (absent.length > 0) {
    return { members: [], evidenceRows: [], failures: [{ scope: 'credentials', reason: `jira credentials absent: ${absent.join(', ')}` }] }
  }
  try {
    const response = await fetchImpl(treeUrl(config, buildTreeJql(featureId, extraKeys)), {
      headers: {
        Authorization: `Basic ${Buffer.from(`${config.email}:${config.token}`).toString('base64')}`,
        Accept: 'application/json',
      },
    })
    if (!response?.ok) {
      return { members: [], evidenceRows: [], failures: [{ scope: 'search', reason: `jira search returned HTTP ${response?.status ?? 'unknown'}` }] }
    }
    const body = await response.json()
    const issues = Array.isArray(body?.issues) ? body.issues : []
    // Sorted by key, not left in Jira's return order: the ledger is a record
    // two runs get diffed against each other, and a diff that churns on the
    // search backend's ordering is a diff nobody reads.
    const members = issues.map(memberOf)
      .filter((member) => JIRA_KEY.test(member.key))
      .sort((a, b) => a.key.localeCompare(b.key))
    const total = Number(body?.total)
    const searchFailures = Number.isFinite(total) && total > issues.length
      ? [{ scope: 'search', reason: `jira search truncated: ${issues.length} of ${total} issues returned` }]
      : []
    return {
      members,
      evidenceRows: evidenceRowsFromIssues(issues),
      failures: [...searchFailures, ...commentTruncationFailures(issues)],
    }
  } catch (error) {
    return { members: [], evidenceRows: [], failures: [{ scope: 'search', reason: describeError(error) }] }
  }
}

const OFF = Object.freeze({
  status: 'off', rows: [], excludedKeys: [], includedKeys: [], unresolved: [],
  failures: [], asOf: null, excludeDefects: false,
})

/**
 * I/O: the exclusion verdict for this run, or an inert `off` result.
 *
 * Reads the STICKY stamp on `task`, never live env — see backtestCutoffEnv.
 * On a normal run it returns without touching the network at all.
 */
export async function resolveBacktestExclusions({ featureId, task, extraKeys = [], config, fetchImpl = fetch }) {
  const mode = resolveBacktestMode(task)
  if (!mode.enabled) return OFF
  const { members, failures } = await fetchTreeMembers({ featureId, extraKeys, config, fetchImpl })
  if (failures.length > 0 || members.length === 0) {
    return {
      ...OFF,
      status: 'failed',
      asOf: mode.asOf,
      excludeDefects: mode.excludeDefects,
      failures: failures.length > 0 ? failures : [{ scope: 'search', reason: 'jira search returned no issues for the feature tree' }],
    }
  }
  const classified = classifyTreeByCutoff({
    members,
    cutoff: parseAsOf(mode.asOf),
    featureId,
    excludeDefects: mode.excludeDefects,
  })
  return {
    status: classified.status,
    rows: classified.rows,
    excludedKeys: excludedKeysOf(classified),
    includedKeys: classified.included,
    unresolved: classified.unresolved,
    failures: [],
    asOf: mode.asOf,
    excludeDefects: mode.excludeDefects,
  }
}

/**
 * I/O: the on-disk record. Both forms are written — JSON for the pipeline,
 * markdown for the operator — because a leaky run and a clean run must be
 * distinguishable after the fact by reading the run directory.
 */
export async function writeBacktestCutoffArtifact({ featureId, runDir, result }) {
  if (!result || result.status === 'off') return []
  const contextDir = join(runDir, 'context')
  await mkdir(contextDir, { recursive: true })
  const jsonPath = join(contextDir, `backtest_cutoff_${featureId}.json`)
  const mdPath = join(contextDir, `backtest_cutoff_${featureId}.md`)
  const ledger = {
    feature_id: featureId,
    as_of: result.asOf,
    exclude_defects: result.excludeDefects,
    status: result.status,
    excluded_keys: result.excludedKeys,
    included_keys: result.includedKeys,
    unresolved_keys: result.unresolved,
    failures: result.failures,
    rows: result.rows,
  }
  await writeFile(jsonPath, `${JSON.stringify(ledger, null, 2)}\n`, 'utf8')
  await writeFile(mdPath, `${renderBacktestLedgerMarkdown(featureId, result)}\n`, 'utf8')
  return [jsonPath, mdPath]
}

/** Pure: the operator-facing form of the ledger. */
function renderBacktestLedgerMarkdown(featureId, result) {
  const header = [
    `# Backtest Cutoff Ledger: ${featureId}`,
    '',
    `- as-of: ${result.asOf ?? '(none)'}`,
    `- exclude-defects: ${result.excludeDefects ? 'yes' : 'no'}`,
    `- status: ${result.status}`,
    `- excluded: ${result.excludedKeys.length > 0 ? result.excludedKeys.join(', ') : '(none)'}`,
    ...(result.unresolved.length > 0 ? [`- UNRESOLVED (retained, not verified): ${result.unresolved.join(', ')}`] : []),
    ...(result.failures.length > 0 ? [`- failures: ${result.failures.map((f) => f.reason).join('; ')}`] : []),
    '',
  ]
  return [...header, renderExclusionTable(result)].join('\n')
}
