import { lstat, readdir, readFile, realpath, rename, writeFile } from 'node:fs/promises'
import { join, relative, resolve } from 'node:path'
import { createHash } from 'node:crypto'
import { buildCampaignReport } from './reportBuilder.mjs'
import { createSemanticArchiveReader } from './semanticArchiveReader.mjs'
import { expectedSemanticGroups, validateSemanticGroupRows } from './semanticContract.mjs'
import { classifyAttempts } from './attemptEligibility.mjs'
import { parseJournal } from './journalRecord.mjs'
import { projectCampaignEvents } from './campaignProjection.mjs'
import { loadReplayBars, readCanonicalCostReports, readOptionalCampaignProjection } from './replayBars.mjs'
import { buildOfficialCases, parseCostRecord, renderOfficialMarkdown } from './replayReport.mjs'

const SHA = /^[0-9a-f]{64}$/
const hashFile = async path => createHash('sha256').update(await readFile(path)).digest('hex')
const hashBytes = bytes => createHash('sha256').update(bytes).digest('hex')
const semanticReader = () => createSemanticArchiveReader({
  fs: { readdir, readFile, lstat, realpath }, hashBytes,
  hashDirectorySnapshot: files => files.toSorted((left, right) => left.relativePath.localeCompare(right.relativePath)).reduce((hash, file) => hash.update(file.relativePath).update('\0').update(file.bytes).update('\0'), createHash('sha256')).digest('hex'),
})
const same = (left, right) => ['campaign', 'case_id', 'lane', 'trial', 'attempt'].every(key => left?.[key] === right?.[key])
const identityKey = identity => [identity?.campaign, identity?.case_id, identity?.lane, identity?.trial, identity?.attempt].join('\0')
const projectionKey = identity => [identity?.case_id, identity?.lane, identity?.trial, identity?.attempt].join('/')
const contained = (root, path) => { const rel = relative(resolve(root), resolve(path)); return rel !== '' && !rel.startsWith('..') }
const pathConfigured = (root, path, { cases, lanes, case_id }) => {
  const [feature, lane] = relative(root, path).split('/')
  return (!cases || cases.includes(feature)) && (!lanes || lanes.includes(lane)) && (!case_id || feature === case_id)
}
const configured = (identity, { laneTrialCount }) => !laneTrialCount || (identity.trial >= 1 && identity.trial <= laneTrialCount(identity.lane) && identity.attempt >= 1)

const filesBelow = async root => {
  const walk = async path => (await Promise.all((await readdir(path, { withFileTypes: true })).map(async entry => entry.isDirectory() ? walk(join(path, entry.name)) : [join(path, entry.name)]))).flat()
  try { return await walk(root) } catch (error) { if (error?.code === 'ENOENT') return []; throw error }
}
const archiveKey = row => `${row.judge}/${row.run}/${row.destination}`
const archiveGroups = receipts => [...new Map(receipts.map(row => [archiveKey(row), { row, rows: receipts.filter(other => archiveKey(other) === archiveKey(row)), ids: receipts.filter(other => archiveKey(other) === archiveKey(row)).map(other => other.id).toSorted() }])).values()]
const validateSemantic = async ({ receipts, exact, identity, outputRoot }) => {
  const expected = expectedSemanticGroups({ exact, identity, outputRoot: await realpath(outputRoot) }); const groups = archiveGroups(receipts ?? [])
  if ((receipts ?? []).length !== expected.reduce((sum, group) => sum + group.ids.length, 0) || groups.length !== expected.length) throw new Error(`CAMPAIGN_REPORT: semantic receipt groups are incomplete or extra (expected ${expected.length}/${expected.reduce((sum, group) => sum + group.ids.length, 0)}, got ${groups.length}/${(receipts ?? []).length})`)
  return Promise.all(expected.map(group => {
    const found = groups.find(item => archiveKey(item.row) === archiveKey(group))
    if (!found || JSON.stringify(found.ids) !== JSON.stringify(group.ids) || !found.ids.every(id => (receipts ?? []).filter(row => archiveKey(row) === archiveKey(group) && row.id === id).length === 1) || !(receipts ?? []).filter(row => archiveKey(row) === archiveKey(group)).every(row => same(row.identity, group.identity) && row.role === group.role && row.destination === group.destination)) throw new Error(`CAMPAIGN_REPORT: semantic receipt group contract failed for ${group.judge}/${group.run}`)
    return semanticReader().readSemanticArchive({ destination: group.destination, receipt: found.row, identity: group.identity, judge: group.judge, run: group.run, expectedVerdictIds: group.ids }).then(snapshot => validateSemanticGroupRows({ rows: found.rows, group, snapshot }))
  }))
}

const identityFromPath = (root, path, campaign, expectedFile = 'issued-receipts.json') => {
  const [case_id, lane, trialPart, attemptPart, file] = relative(root, path).split('/')
  const trial = Number(/^trial-(0|[1-9]\d*)$/.exec(trialPart)?.[1]); const attempt = Number(/^attempt-(0|[1-9]\d*)$/.exec(attemptPart)?.[1])
  if (file !== expectedFile || !case_id || !lane || !Number.isSafeInteger(trial) || !Number.isSafeInteger(attempt)) throw new Error('CAMPAIGN_REPORT: invalid attempt artifact path')
  return Object.freeze({ campaign, case_id, lane, trial, attempt })
}

const canaryKeys = ({ campaign, canaries = [] }) => new Set(canaries.map(coordinate => identityKey({ campaign, ...coordinate })))
const markCanary = (attempt, keys) => keys.has(identityKey(attempt.identity)) ? Object.freeze({ ...attempt, reporting_role: 'canary' }) : attempt

const readEventProjection = async outputRoot => {
  const path = join(outputRoot, 'events.jsonl')
  const [bytes, info] = await Promise.all([readFile(path, 'utf8'), lstat(path)])
  const journal = parseJournal(bytes)
  if (info.isSymbolicLink() || !info.isFile()) throw new Error('CAMPAIGN_REPORT: invalid campaign event journal')
  return projectCampaignEvents(journal.events)
}

const readExactOnlyCanary = async (path, identity, projection) => {
  const digestPath = `${path}.sha256`
  const [exact, expectedDigest, exactInfo, digestInfo] = await Promise.all([readFile(path, 'utf8').then(JSON.parse), readFile(digestPath, 'utf8').then(value => value.trim()), lstat(path), lstat(digestPath)])
  const eventState = projection?.attempts?.[projectionKey(identity)]
  if (exactInfo.isSymbolicLink() || digestInfo.isSymbolicLink() || !exactInfo.isFile() || !digestInfo.isFile()
    || !SHA.test(expectedDigest) || await hashFile(path) !== expectedDigest || exact.status !== 'valid' || !same(exact.identity, identity)
    || eventState?.stage !== 'qpo_completed' || eventState?.exact !== 'valid' || eventState?.exact_digest !== expectedDigest || !same(eventState.identity, identity)) throw new Error('CAMPAIGN_REPORT: invalid exact-only canary receipt or event binding')
  return Object.freeze({ identity, reporting_role: 'canary', exact, semantic: Object.freeze({ receipts: [] }), reconciliation: Object.freeze({ status: 'not_run', rows: [] }), semantic_archives: Object.freeze([]), semantic_snapshots: Object.freeze([]), issued_path: path })
}

const readIssued = async (path, identity, outputRoot) => {
  const root = path.slice(0, -'/issued-receipts.json'.length)
  const canonicalRoot = await realpath(root)
  const issued = JSON.parse(await readFile(path, 'utf8'))
  for (const name of ['exact', 'semantic', 'reconciliation']) {
    const receipt = issued[name]
    const canonicalPath = typeof receipt?.path === 'string' ? await realpath(receipt.path) : ''
    if (!contained(canonicalRoot, canonicalPath) || !SHA.test(receipt?.digest ?? '') || await hashFile(canonicalPath) !== receipt.digest) throw new Error(`CAMPAIGN_REPORT: invalid ${name} issued receipt`)
  }
  const [exact, semantic, reconciliation] = await Promise.all(['exact', 'semantic', 'reconciliation'].map(name => readFile(issued[name].path, 'utf8').then(JSON.parse)))
  if (!same(exact.identity, identity) || (reconciliation.rows ?? []).some(row => !same(row.identity, identity))) throw new Error('CAMPAIGN_REPORT: issued receipt identity is foreign to its attempt path')
  if (exact.status !== 'valid') return Object.freeze({ identity, exact, semantic, reconciliation, semantic_archives: Object.freeze([]), semantic_snapshots: Object.freeze([]), issued_path: path })
  const snapshots = await validateSemantic({ receipts: semantic.receipts ?? [], exact, identity, outputRoot })
  if ((semantic.receipts ?? []).some(row => !same(row.identity, identity))) throw new Error('CAMPAIGN_REPORT: semantic receipt identity is foreign to its attempt path')
  const semantic_archives = snapshots.map(snapshot => ({ destination: snapshot.receipt.destination, judge: snapshot.receipt.judge, run: snapshot.receipt.run, role: snapshot.receipt.role, identity: snapshot.receipt.identity, digest: snapshot.directoryDigest, results: snapshot.results }))
  return Object.freeze({ identity, exact, semantic, reconciliation, semantic_archives: Object.freeze(semantic_archives), semantic_snapshots: snapshots, issued_path: path })
}

export const discoverIssuedAttempts = async ({ outputRoot, campaign, case_id, cases, lanes, laneTrialCount, canaries = [] }) => {
  const root = join(outputRoot, 'evaluations')
  const files = await filesBelow(root)
  const keys = canaryKeys({ campaign, canaries })
  const scope = { cases, lanes, case_id }
  const issuedCoordinates = files.filter(path => path.endsWith('/issued-receipts.json') && pathConfigured(root, path, scope)).map(path => ({ path, identity: identityFromPath(root, path, campaign) })).filter(row => configured(row.identity, { laneTrialCount }))
  const issued = await Promise.all(issuedCoordinates.map(row => readIssued(row.path, row.identity, outputRoot)))
  const issuedKeys = new Set(issued.map(attempt => identityKey(attempt.identity)))
  const exactCandidates = files.filter(path => /\/exact(?:\.recovery-\d+)?\.json$/.test(path) && pathConfigured(root, path, scope)).map(path => {
    const file = relative(root, path).split('/').at(-1)
    return { path, identity: identityFromPath(root, path, campaign, file) }
  }).filter(row => configured(row.identity, { laneTrialCount }) && keys.has(identityKey(row.identity)) && !issuedKeys.has(identityKey(row.identity)))
  const projection = exactCandidates.length ? await readEventProjection(outputRoot) : null
  const grouped = Map.groupBy(exactCandidates, row => identityKey(row.identity)); const exactOnlyCoordinates = []
  for (const rows of grouped.values()) {
    const state = projection?.attempts?.[projectionKey(rows[0].identity)]
    const matches = (await Promise.all(rows.map(async row => ({ row, digest: await readFile(`${row.path}.sha256`, 'utf8').then(value => value.trim()) })))).filter(value => value.digest === state?.exact_digest)
    if (matches.length !== 1) throw new Error('CAMPAIGN_REPORT: invalid exact-only canary receipt or event binding')
    exactOnlyCoordinates.push(matches[0].row)
  }
  const exactOnly = await Promise.all(exactOnlyCoordinates.map(row => readExactOnlyCanary(row.path, row.identity, projection)))
  const attempts = [...issued.map(attempt => markCanary(attempt, keys)), ...exactOnly]
  return Object.freeze(attempts.toSorted((left, right) => JSON.stringify(left.identity).localeCompare(JSON.stringify(right.identity))))
}

export const repetitionStatus = ({ attempts, config, case_id }) => {
  const classified = classifyAttempts(attempts)
  const cases = case_id ? [case_id] : config.cases
  const rows = cases.flatMap(feature => config.lanes.map(lane => {
    const observedTrials = new Set(classified.filter(item => item.identity.case_id === feature && item.identity.lane === lane && item.score_eligible && item.canonical_status === 'canonical').map(item => item.identity.trial))
    const required = config.laneTrialCount(lane)
    const required_trials = Array.from({ length: required }, (_value, index) => index + 1)
    const observed = observedTrials.size
    return { case_id: feature, lane, observed, required, required_trials, complete: required_trials.every(trial => observedTrials.has(trial)) }
  }))
  return Object.freeze({ complete: rows.every(row => row.complete), rows })
}

const atomicWrite = async (path, bytes) => { const temporary = `${path}.${process.pid}.${Date.now()}.tmp`; await writeFile(temporary, bytes); await rename(temporary, path) }

export const createReportRepository = ({ outputRoot, config, campaignsRoot, readBars } = {}) => {
  const report = async ({ campaign, case_id }) => {
    const bars = await loadReplayBars({ config, campaignsRoot, readBars })
    const attempts = classifyAttempts(await discoverIssuedAttempts({ outputRoot, campaign, case_id, cases: config.cases, lanes: config.lanes, laneTrialCount: config.laneTrialCount, canaries: config.canaries }))
    if (!attempts.length && !bars) throw new Error('CAMPAIGN_REPORT: no reportable evaluation receipts in requested scope')
    const projection = bars ? await readOptionalCampaignProjection(outputRoot, readEventProjection) : null
    const repetition = repetitionStatus({ attempts, config, case_id })
    const first = attempts[0]
    const archiveCoordinates = (first?.semantic_snapshots ?? []).map(snapshot => ({ destination: snapshot.receipt.destination, judge: snapshot.receipt.judge, run: snapshot.receipt.run, role: snapshot.receipt.role, identity: snapshot.receipt.identity, digest: snapshot.directoryDigest, results: snapshot.results }))
    const costRecords = bars ? await readCanonicalCostReports({ outputRoot, attempts, parseCostRecord }) : []
    const official = bars ? buildOfficialCases({ config, attempts, projection, bars, costRecords, case_id }) : undefined
    const built = buildCampaignReport({ exact: first?.exact ?? {}, reconciliation: first?.reconciliation ?? {}, semantic_archives: archiveCoordinates, attempts, scope: { campaign, case_id: case_id ?? null }, repetition, official, officialMarkdown: official ? renderOfficialMarkdown(official) : undefined })
    const root = case_id ? join(outputRoot, 'reports', case_id) : join(outputRoot, 'reports')
    await import('node:fs/promises').then(fs => fs.mkdir(root, { recursive: true }))
    const path = join(root, 'preliminary.md'); const jsonPath = join(root, 'preliminary.json'); const digestPath = join(root, 'preliminary.sha256')
    await Promise.all([atomicWrite(path, built.markdown), atomicWrite(jsonPath, `${JSON.stringify(built.json, null, 2)}\n`), atomicWrite(digestPath, `${built.digest}\n`)])
    return { ...built, path, json_path: jsonPath, digest_path: digestPath }
  }
  const verifyFeature = async ({ campaign, case_id }) => { const attempts = classifyAttempts(await discoverIssuedAttempts({ outputRoot, campaign, case_id, cases: config.cases, lanes: config.lanes, laneTrialCount: config.laneTrialCount, canaries: config.canaries })); const repetition = repetitionStatus({ attempts, config, case_id }); return { ok: repetition.complete, repetition } }
  return Object.freeze({ report, verifyFeature })
}
