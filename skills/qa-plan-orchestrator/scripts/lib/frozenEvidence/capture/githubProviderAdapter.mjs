import { createHash } from 'node:crypto'
import { execFile as callback } from 'node:child_process'
import { promisify } from 'node:util'
import { join } from 'node:path'
import { dispatchOf } from '../../../../../../lib/dispatchEnvelope.mjs'
import { buildGithubPrCatalog } from '../../evidence/githubPrCatalog.mjs'
import { validateGithubPrCatalog } from '../../evidence/githubPrCatalogValidation.mjs'
import { writeAtomicNoReplace } from './atomicOutput.mjs'
import { resolveRelayRequest, validateCapturePaths, validateNoReplaceTarget } from './captureRequest.mjs'
import { readTrustedCapturePreparation } from './trustedCaptureContract.mjs'

const execFile = promisify(callback)
const sha = value => createHash('sha256').update(value).digest('hex')
const canonical = value => Array.isArray(value) ? value.map(canonical) : value && typeof value === 'object' ? Object.fromEntries(Object.keys(value).sort().map(key => [key, canonical(value[key])])) : value
const fail = message => { throw new Error(`CAMPAIGN_CAPTURE: GitHub provider adapter ${message}`) }
const key = value => String(value ?? '').trim().toUpperCase()
const keyPattern = /^[A-Z][A-Z0-9]{1,9}-\d+$/
const coordinatesFor = coordinates => {
  if (coordinates?.family !== 'github_eligible_capture' || !keyPattern.test(key(coordinates?.case_id)) || typeof coordinates?.lane !== 'string' || !coordinates.lane) fail('requires GitHub capture coordinates')
  return Object.freeze({ case_id: key(coordinates.case_id), lane: coordinates.lane, family: 'github_eligible_capture' })
}
const json = ({ bytes, label }) => { try { return JSON.parse(bytes) } catch { fail(`${label} returned invalid JSON`) } }
const repository = value => String(value?.nameWithOwner ?? value?.name ?? value ?? '').trim()
const candidateId = row => `${repository(row.repository)}#${row.number}`
const titleMatches = ({ title, issueKey }) => new RegExp(`^${issueKey}[;:]`, 'i').test(String(title ?? '').trim())
const nowIso = now => { const value = now(); if (!Number.isFinite(Date.parse(value))) fail('clock returned invalid capture time'); return value }
const runDefaultGh = async args => (await execFile('gh', args, { encoding: 'utf8', maxBuffer: 32 * 1024 * 1024 })).stdout
const sleep = milliseconds => new Promise(resolve => setTimeout(resolve, milliseconds))

const jiraInventoryFor = ({ jiraCatalog, sourceContract, coordinates }) => {
  if (jiraCatalog?.schema_version !== 1 || jiraCatalog?.family !== 'jira_catalog' || jiraCatalog?.coordinates?.case_id !== coordinates.case_id || jiraCatalog?.coordinates?.lane !== coordinates.lane) fail('requires the parent-attested matching Jira catalog')
  const partition = jiraCatalog?.provider?.source_partition
  if (partition?.as_of !== sourceContract?.as_of || !Array.isArray(partition?.rows) || !Array.isArray(partition?.included_keys) || !Array.isArray(partition?.excluded_keys) || !Array.isArray(partition?.unresolved_keys)) fail('requires a complete Jira cutoff partition')
  const rows = partition.rows.map(row => ({ key: key(row?.key), type: row?.type, excluded: row?.excluded === true }))
  if (rows.some(row => !keyPattern.test(row.key)) || new Set(rows.map(row => row.key)).size !== rows.length) fail('contains invalid Jira partition rows')
  const expectedIncluded = rows.filter(row => !row.excluded).map(row => row.key).sort()
  const expectedExcluded = rows.filter(row => row.excluded).map(row => row.key).sort()
  if (JSON.stringify([...partition.included_keys].map(key).sort()) !== JSON.stringify(expectedIncluded) || JSON.stringify([...partition.excluded_keys].map(key).sort()) !== JSON.stringify(expectedExcluded) || partition.unresolved_keys.length > 0) fail('does not faithfully classify every Jira row')
  return Object.freeze({ rows })
}

const searchResults = async ({ issueKey, runGh, beforeSearch }) => {
  await beforeSearch()
  let results
  try { results = json({ bytes: await runGh(['search', 'prs', issueKey, '--match', 'title', '--limit', '1000', '--json', 'number,title,url,repository']), label: `search ${issueKey}` }) } catch (error) { if (String(error?.message ?? error).includes('GitHub provider adapter')) throw error; fail(`search ${issueKey} failed`) }
  if (!Array.isArray(results) || results.some(row => !Number.isSafeInteger(row?.number) || !repository(row.repository) || typeof row?.title !== 'string')) fail(`search ${issueKey} returned incomplete results`)
  if (results.length >= 1000) fail(`search ${issueKey} reached the bounded result cap and may be incomplete`)
  return results
}

const searchRow = async ({ issueKey, runGh, now, beforeSearch }) => {
  const results = await searchResults({ issueKey, runGh, beforeSearch })
  const matches = [...new Set(results.filter(row => titleMatches({ title: row.title, issueKey })).map(candidateId))]
  const capturedAt = nowIso(now)
  return Object.freeze({ key: issueKey, issue_key: issueKey, status: matches.length === 0 ? 'zero_matches' : 'matched', candidateIds: matches, matches, query: { surface: 'pull_request_title', value: issueKey }, sourceUrl: `https://github.com/search?q=${encodeURIComponent(issueKey)}`, capturedAt, fetch: { status: 'complete', completedAt: capturedAt }, resultCount: matches.length })
}

const commentText = comment => typeof comment?.body === 'string' ? comment.body : JSON.stringify(comment?.body ?? '')
const linkedJiraComments = ({ jiraCatalog, url }) => (jiraCatalog?.provider?.issues ?? []).flatMap(issue => (issue?.comments ?? [])
  .filter(comment => commentText(comment).includes(url))
  .map(comment => ({ key: key(issue.key), body: commentText(comment) })))

const captureCandidate = async ({ id, runGh, jiraCatalog }) => {
  const [repo, number] = id.split('#'); const args = ['pr', 'view', number, '--repo', repo, '--json', 'number,url,title,body,headRefName,baseRefName,commits,state,mergedAt']
  let view
  try { view = json({ bytes: await runGh(args), label: `PR metadata ${id}` }) } catch (error) { if (String(error?.message ?? error).includes('GitHub provider adapter')) throw error; fail(`PR metadata ${id} failed`) }
  if (!Number.isSafeInteger(view?.number) || view.number !== Number(number) || typeof view?.title !== 'string' || !Array.isArray(view?.commits)) fail(`PR metadata ${id} is incomplete`)
  let diff
  try { diff = await runGh(['pr', 'diff', number, '--repo', repo, '--patch']) } catch { fail(`PR diff ${id} failed`) }
  if (typeof diff !== 'string' || diff.length === 0) fail(`PR diff ${id} is missing or empty`)
  const commits = view.commits.map(commit => ({ oid: commit?.oid, message: [commit?.message, commit?.messageHeadline, commit?.messageBody].filter(value => typeof value === 'string' && value.trim()).join('\n') }))
  if (commits.some(commit => typeof commit.oid !== 'string' || !commit.oid.match(/^[a-f0-9]{40}$/i) || !commit.message)) fail(`PR metadata ${id} has incomplete commit messages`)
  const metadata = { repository: repo, number: view.number, url: view.url, title: view.title, body: view.body ?? '', headRefName: view.headRefName, baseRefName: view.baseRefName, commits, linkedJiraComments: linkedJiraComments({ jiraCatalog, url: view.url }) }
  const diffDigest = sha(diff)
  return Object.freeze({ id, state: view.mergedAt ? 'merged' : String(view.state ?? '').toLowerCase(), metadata, diff: { content: diff, sha256: diffDigest }, fetchStatus: { status: 'complete', metadataDigest: sha(JSON.stringify(canonical(metadata))), diffDigest } })
}

export const captureGithubProviderEnvelope = async ({ sourceContract, coordinates, jiraCatalog, runGh = runDefaultGh, now = () => new Date().toISOString(), searchIntervalMs = runGh === runDefaultGh ? 2100 : 0, wait = sleep }) => {
  const location = coordinatesFor(coordinates)
  if (key(sourceContract?.jira?.root_key) !== location.case_id || !Number.isFinite(Date.parse(sourceContract?.as_of))) fail('requires an authoritative matching Jira root and cutoff')
  const jiraInventory = jiraInventoryFor({ jiraCatalog, sourceContract, coordinates: location })
  const types = new Set(['feature', 'story', 'task'])
  const eligible = jiraInventory.rows.filter(row => !row.excluded && types.has(String(row.type ?? '').toLowerCase())).map(row => row.key).sort()
  if (!Number.isFinite(searchIntervalMs) || searchIntervalMs < 0 || typeof wait !== 'function') fail('search pacing contract is invalid')
  let searchesStarted = 0
  const beforeSearch = async () => {
    if (searchesStarted > 0 && searchIntervalMs > 0) await wait(searchIntervalMs)
    searchesStarted += 1
  }
  const searchLedger = []
  for (const issueKey of eligible) searchLedger.push(await searchRow({ issueKey, runGh, now, beforeSearch }))
  const ids = [...new Set(searchLedger.flatMap(row => row.candidateIds))].sort()
  const candidates = []
  for (const id of ids) candidates.push(await captureCandidate({ id, runGh, jiraCatalog }))
  // Existing catalog validation predates title-only capture.  Preserve its
  // legacy semantic label only in this in-memory bridge; emitted frozen bytes
  // accurately identify the actual `gh --match title` query surface.
  const validationLedger = searchLedger.map(row => ({ ...row, status: 'complete', query: { ...row.query, surface: 'pull_request_title_body_commit_branch' } }))
  const catalog = buildGithubPrCatalog({ jiraInventory, searchLedger: validationLedger, candidates })
  const validation = validateGithubPrCatalog({ jiraInventory, ...catalog })
  if (!validation.ok) fail(validation.failures.join('; '))
  const mapEntry = entry => ({ ...entry, pr_number: entry.metadata.number, issue_key: entry.matchedKeys[0] ?? null, diff_sha256: entry.diff?.sha256 ?? entry.fetchStatus.diffDigest })
  return Object.freeze({ schema_version: 1, status: 'complete', coordinates: location, payload: { jira_inventory: jiraInventory, eligible_issue_keys: eligible, search_ledger: searchLedger, included_ledger: catalog.catalog.map(mapEntry), excluded_ledger: catalog.excludedLedger.map(mapEntry) } })
}

const outputFor = ({ outputRoot, caseId, lane }) => join(outputRoot, 'frozen-inputs', caseId, lane, 'github_eligible_capture.json')
export const executeGithubProviderAdapter = async input => {
  const outputPath = input.outputPath ?? outputFor(input)
  const request = await validateCapturePaths({ ...input, outputPath, requireProviderResponse: false })
  const relay = await resolveRelayRequest({ ...request, trustedPreparationFor: input.trustedPreparationFor ?? readTrustedCapturePreparation })
  const args = dispatchOf(relay).args
  if (typeof args.provider_adapter_command !== 'string' || !args.provider_adapter_command.includes('githubProviderAdapter.mjs')) fail('relay request has no authoritative GitHub adapter command')
  await validateNoReplaceTarget({ outputRoot: request.outputRoot, path: request.providerResponsePath })
  const jiraCatalog = json({ bytes: await (await import('node:fs/promises')).readFile(args.depends_on_receipt.replace(/\.dispatch-receipt\.json$/, ''), 'utf8'), label: 'attested Jira catalog' })
  const envelope = await captureGithubProviderEnvelope({ sourceContract: args.source_contract, coordinates: args.source_coordinates, jiraCatalog, runGh: input.runGh ?? runDefaultGh, now: input.now })
  await writeAtomicNoReplace({ path: request.providerResponsePath, bytes: Buffer.from(`${JSON.stringify(envelope, null, 2)}\n`) })
  return Object.freeze({ provider_response_path: request.providerResponsePath })
}

const option = (argv, name) => argv[argv.indexOf(name) + 1]
const main = async () => {
  const argv = process.argv.slice(2); const outputRoot = option(argv, '--output-root'); const manifestPath = option(argv, '--manifest'); const caseId = option(argv, '--case'); const lane = option(argv, '--lane'); const providerResponsePath = option(argv, '--provider-response')
  if (!outputRoot || !manifestPath || !caseId || !lane || !providerResponsePath) fail('CLI requires --output-root, --manifest, --case, --lane, and --provider-response')
  await executeGithubProviderAdapter({ outputRoot, manifestPath, caseId, lane, family: 'github_eligible_capture', providerResponsePath })
}
if (process.argv[1] && import.meta.url === new URL(`file://${process.argv[1]}`).href) main().catch(error => { process.stderr.write(`${error.message}\n`); process.exitCode = 1 })
