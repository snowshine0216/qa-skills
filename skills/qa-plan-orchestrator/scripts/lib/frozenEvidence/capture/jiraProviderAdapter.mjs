import { join } from 'node:path'
import { dispatchOf } from '../../../../../../lib/dispatchEnvelope.mjs'
import { getJiraConfig } from '../../../../../../lib/env.mjs'
import { classifyTreeByCutoff, parseAsOf } from '../../evidence/backtestCutoff.mjs'
import { buildTreeJql } from '../../evidence/backtestCutoffIO.mjs'
import { fetchIssueComments } from '../../evidence/jiraCommentIO.mjs'
import { fetchJiraTreeSearch } from '../../evidence/jiraTreeSearchIO.mjs'
import { writeAtomicNoReplace } from './atomicOutput.mjs'
import { resolveRelayRequest, validateCapturePaths, validateNoReplaceTarget } from './captureRequest.mjs'
import { readTrustedCapturePreparation } from './trustedCaptureContract.mjs'

const fail = message => { throw new Error(`CAMPAIGN_CAPTURE: Jira provider adapter ${message}`) }
const keyOf = issue => String(issue?.key ?? '').trim().toUpperCase()
const jiraKey = /^[A-Z][A-Z0-9]{1,9}-\d+$/

const requireCoordinates = coordinates => {
  if (coordinates?.family !== 'jira_catalog' || !jiraKey.test(String(coordinates?.case_id ?? '').trim().toUpperCase()) || typeof coordinates?.lane !== 'string' || !coordinates.lane) fail('requires Jira catalog coordinates')
  return Object.freeze({ case_id: String(coordinates.case_id).trim().toUpperCase(), lane: coordinates.lane, family: 'jira_catalog' })
}

const rootOf = sourceContract => {
  const root = String(sourceContract?.jira?.root_key ?? '').trim().toUpperCase()
  if (!jiraKey.test(root)) fail('requires an authoritative Jira root key')
  const cutoff = parseAsOf(sourceContract?.as_of)
  if (!cutoff.ok) fail('requires a valid source_contract.as_of cutoff')
  return Object.freeze({ root, cutoff })
}

const partition = ({ members, root, cutoff }) => {
  const classified = classifyTreeByCutoff({ members, cutoff, featureId: root })
  const unresolved = new Set(classified.unresolved)
  const excluded = classified.excluded.map(row => row.key)
  const excludedSet = new Set(excluded)
  const included = classified.rows
    .map(row => row.key)
    .filter(key => !excludedSet.has(key) && !unresolved.has(key))
  return Object.freeze({
    as_of: cutoff.iso,
    status: classified.status,
    rows: classified.rows,
    included_keys: included,
    excluded_keys: excluded,
    unresolved_keys: classified.unresolved,
  })
}

const normalizedIssue = ({ issue, comments, pagination }) => Object.freeze({
  ...issue,
  fields: { ...(issue?.fields ?? {}), comment: { comments, total: comments.length } },
  description_complete: true,
  comments_complete: true,
  comments_truncated: false,
  comments,
  comment_pagination: pagination,
})

const tree = ({ root, issues }) => Object.freeze({
  root_key: root,
  edges: issues.map(keyOf).filter(key => key !== root).map(childKey => ({ parent_key: root, child_key: childKey })),
})

export const mapBounded = async ({ items, limit = 6, mapper }) => {
  if (!Number.isInteger(limit) || limit < 1) throw new Error('CAMPAIGN_CAPTURE: Jira provider adapter concurrency limit must be positive')
  const results = Array(items.length); let next = 0
  const worker = async () => {
    while (next < items.length) {
      const index = next; next += 1
      results[index] = await mapper(items[index], index)
    }
  }
  await Promise.all(Array.from({ length: Math.min(limit, items.length) }, worker))
  return results
}

/**
 * The only live Jira I/O in the capture path. It receives its root and cutoff
 * exclusively from QPO's source contract, follows Jira cursor pages until the
 * provider says `isLast`, then retrieves every issue's full comment stream.
 */
export const captureJiraProviderEnvelope = async ({ sourceContract, coordinates, config = getJiraConfig(), fetchImpl = fetch, commentConcurrency = 6 }) => {
  const source = rootOf(sourceContract)
  const location = requireCoordinates(coordinates)
  if (location.case_id !== source.root) fail('coordinates do not match the authoritative Jira root')
  const searched = await fetchJiraTreeSearch({ jql: buildTreeJql(source.root), config, fetchImpl })
  if (searched.failures.length > 0 || searched.issues.length === 0 || searched.pagination?.complete !== true) fail(searched.failures.map(row => row.reason).join('; ') || 'returned no complete Jira tree')
  const members = searched.issues.map(issue => ({ key: keyOf(issue), type: issue?.fields?.issuetype?.name ?? null, created: issue?.fields?.created ?? null }))

  const streams = await mapBounded({ items: searched.issues, limit: commentConcurrency, mapper: async issue => ({
    issue, result: await fetchIssueComments({ issueKey: keyOf(issue), config, fetchImpl }),
  }) })
  const commentFailures = streams.flatMap(({ result }) => result.failures)
  if (commentFailures.length > 0 || streams.some(({ result }) => result.pagination?.complete !== true)) fail(commentFailures.map(row => row.reason).join('; ') || 'did not complete every Jira comment stream')

  const issues = streams
    .map(({ issue, result }) => normalizedIssue({ issue, comments: result.comments, pagination: result.pagination }))
    .sort((left, right) => keyOf(left).localeCompare(keyOf(right)))
  const payload = Object.freeze({
    tree: tree({ root: source.root, issues }),
    issues,
    pagination: searched.pagination,
    source_partition: partition({ members, root: source.root, cutoff: source.cutoff }),
    truncated: false,
  })
  return Object.freeze({ schema_version: 1, status: 'complete', coordinates: location, payload })
}

const outputFor = ({ outputRoot, caseId, lane }) => join(outputRoot, 'frozen-inputs', caseId, lane, 'jira_catalog.json')

export const executeJiraProviderAdapter = async input => {
  const outputPath = input.outputPath ?? outputFor(input)
  const request = await validateCapturePaths({ ...input, outputPath, requireProviderResponse: false })
  const relay = await resolveRelayRequest({ ...request, trustedPreparationFor: input.trustedPreparationFor ?? readTrustedCapturePreparation })
  const args = dispatchOf(relay).args
  if (typeof args.provider_adapter_command !== 'string' || !args.provider_adapter_command.includes('jiraProviderAdapter.mjs')) fail('relay request has no authoritative Jira adapter command')
  await validateNoReplaceTarget({ outputRoot: request.outputRoot, path: request.providerResponsePath })
  const envelope = await captureJiraProviderEnvelope({ sourceContract: args.source_contract, coordinates: args.source_coordinates, config: input.config ?? getJiraConfig(), fetchImpl: input.fetchImpl ?? fetch, commentConcurrency: input.commentConcurrency ?? 6 })
  const bytes = Buffer.from(`${JSON.stringify(envelope, null, 2)}\n`)
  await writeAtomicNoReplace({ path: request.providerResponsePath, bytes })
  return Object.freeze({ provider_response_path: request.providerResponsePath })
}

const option = (argv, name) => argv[argv.indexOf(name) + 1]

const main = async () => {
  const argv = process.argv.slice(2)
  const outputRoot = option(argv, '--output-root')
  const manifestPath = option(argv, '--manifest')
  const caseId = option(argv, '--case')
  const lane = option(argv, '--lane')
  const providerResponsePath = option(argv, '--provider-response')
  if (!outputRoot || !manifestPath || !caseId || !lane || !providerResponsePath) fail('CLI requires --output-root, --manifest, --case, --lane, and --provider-response')
  await executeJiraProviderAdapter({ outputRoot, caseId, lane, family: 'jira_catalog', manifestPath, providerResponsePath })
}

if (process.argv[1] && import.meta.url === new URL(`file://${process.argv[1]}`).href) main().catch(error => { process.stderr.write(`${error.message}\n`); process.exitCode = 1 })
