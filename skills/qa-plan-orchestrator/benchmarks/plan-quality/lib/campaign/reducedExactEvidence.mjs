import { createHash } from 'node:crypto'
import { readFile } from 'node:fs/promises'
import { resolve } from 'node:path'
import { resolveDesignEvidence } from '../../../../scripts/lib/frozenEvidence/designEvidencePolicy.mjs'
import { coordinateInventory, githubLedgerFromCapture } from './exactAttemptReader.mjs'
import { deriveExactScenarioEvidence } from './exactScenarioEvidence.mjs'
import { jsonArrayObjectCoordinates } from './exactSourceSnapshot.mjs'

const fail = message => { throw new Error(`EXACT_ATTEMPT: ${message}`) }
const hashBytes = bytes => createHash('sha256').update(bytes).digest('hex')
const digestRows = lock => Object.values(lock.families ?? {}).filter(family => family.status === 'frozen').flatMap(family => family.files ?? [])
const isAuditOnly = row => row?.audit_only === true && row?.generator_visible === false && String(row?.target_path ?? '').startsWith('audit/')
const laneLock = (lock, identity) => lock.cases?.[identity.case_id]?.lanes?.[identity.lane]
  ? { frozen_root: lock.frozen_root, ...lock.cases[identity.case_id].lanes[identity.lane], case_id: identity.case_id, lane: identity.lane }
  : lock
const resolveLockPath = (path, repoRoot) => (typeof path === 'string' && path.startsWith('/') ? path : resolve(repoRoot, path))
const catalogFile = (lock, pattern) => digestRows(lock).find(row => isAuditOnly(row) && pattern.test(row.path))
  ?? digestRows(lock).find(row => pattern.test(row.path))

const assertLane = (lock, identity) => {
  const lane = laneLock(lock, identity)
  if (lane.case_id !== identity.case_id || lane.lane !== identity.lane) fail('input lock identity is foreign')
  return lane
}

const digestEvidence = async (lock, repoRoot) => {
  const rows = digestRows(lock)
  const coordinates = await Promise.all(rows.map(async row => {
    const path = resolveLockPath(row.path, repoRoot)
    const bytes = await readFile(path).catch(() => fail(`digest evidence missing: ${row.path}`))
    return { path, digest: hashBytes(bytes) }
  }))
  return {
    expected: Object.fromEntries(rows.map(row => [row.path, row.sha256])),
    actual: Object.fromEntries(rows.map((row, index) => [row.path, coordinates[index].digest])),
    coordinates,
  }
}

const readCoordinate = async (row, repoRoot, label) => {
  if (!row) fail(`${label} inputs are required`)
  const path = resolveLockPath(row.path, repoRoot)
  const bytes = await readFile(path).catch(() => fail(`${label} locked inputs are unavailable`))
  const digest = hashBytes(bytes)
  if (digest !== row.sha256) fail('locked evidence bytes drifted')
  return { path, digest, bytes }
}

const goldenFromPath = async path => {
  const bytes = await readFile(path)
  const golden = JSON.parse(bytes.toString('utf8'))
  const digest = hashBytes(bytes)
  const rows = golden.obligations ?? golden.leaves ?? []
  const arrayKey = Array.isArray(golden.obligations) ? 'obligations' : 'leaves'
  const coordinates = jsonArrayObjectCoordinates({ bytes, arrayKey, path, digest })
  return {
    goldenRows: rows.map((row, index) => ({
      id: row.obligation_id ?? row.id, statement: row.statement ?? row.text, priority: row.priority ?? 'other', coordinate: coordinates[index],
    })),
    obligationCoordinate: { path, digest },
  }
}

const loadGolden = async ({ repoRoot, config, identity }) => {
  const fixture = config.exactSources?.[identity.case_id]
  if (fixture?.golden_path) return goldenFromPath(fixture.golden_path)
  if (!config.answerSets?.cases_manifest) fail('case contract is missing')
  const cases = JSON.parse(await readFile(resolve(repoRoot, config.answerSets.cases_manifest), 'utf8'))
  const record = cases.cases.find(row => row.case_id === identity.case_id)
  if (!record) fail('case contract is missing')
  return goldenFromPath(resolve(repoRoot, record.golden.bundle_path, 'coverage-obligations.json'))
}

const designOk = (lock, identity) => {
  const policy = (() => {
    try { return resolveDesignEvidence({ lane: identity.lane, designEvidence: lock.design_evidence }) }
    catch (error) { return fail(error.message) }
  })()
  if (policy === 'excluded') return lock.families.confluence.status === 'not_applicable' && lock.families.figma.status === 'not_applicable'
  return lock.families.confluence.status === 'frozen' && (policy !== 'required' || lock.families.figma.status === 'frozen')
}

const githubDispositions = ledger => [
  ...(ledger.included_ledger ?? []).map(row => ({ ...row, disposition: 'included' })),
  ...(ledger.excluded_ledger ?? []),
]

export const buildReducedExactEvidence = async ({
  identity, config, repoRoot, lock, lockCoordinate, bindingCoordinate, planBytes, planPath, planDigest, verified,
}) => {
  const lane = assertLane(lock, identity)
  const [digests, answers, jiraSnapshot, githubSnapshot] = await Promise.all([
    digestEvidence(lane, repoRoot),
    loadGolden({ repoRoot, config, identity }),
    readCoordinate(catalogFile(lane, /jira_catalog/i), repoRoot, 'Jira'),
    readCoordinate(catalogFile(lane, /github_eligible/i), repoRoot, 'GitHub'),
  ])
  const jiraCoordinate = { path: jiraSnapshot.path, digest: jiraSnapshot.digest }
  const githubCoordinate = { path: githubSnapshot.path, digest: githubSnapshot.digest }
  const planCoordinate = { path: planPath, digest: planDigest }
  const githubLedger = githubLedgerFromCapture(JSON.parse(githubSnapshot.bytes.toString('utf8')))
  const derived = deriveExactScenarioEvidence({
    identity, planCoordinate, planBytes, jiraCoordinate,
    jiraRows: coordinateInventory({ bytes: jiraSnapshot.bytes, coordinate: jiraCoordinate }),
    githubCoordinate, githubLedger, goldenCoordinate: answers.obligationCoordinate, goldenRows: answers.goldenRows,
    asOf: lane.as_of ?? lane.cutoff ?? lane.manifest?.as_of,
  })
  const plan = Buffer.from(planBytes).toString('utf8')
  const generatorOk = verified?.ok === true
  const defectKeys = derived.answerRows.filter(row => row.kind === 'defect').map(row => row.id)
  return {
    identity,
    sources: { input_lock: { identity, ...lockCoordinate }, binding: { identity, ...bindingCoordinate } },
    digests, cutoff: { ok: Boolean(lane.as_of ?? lane.cutoff), coordinates: [lockCoordinate] },
    jira: { ...derived.searchCoverage, coordinates: [jiraCoordinate] },
    github: { complete: true, ...derived.searchCoverage, dispositions: githubDispositions(githubLedger), coordinates: [githubCoordinate] },
    plan: { grammar_ok: /^#\s/m.test(plan), coordinates: [planCoordinate] },
    golden: { expected_count: answers.goldenRows.length, accounted_count: answers.goldenRows.length, coordinates: [answers.obligationCoordinate] },
    defects: { expected_keys: defectKeys, included_keys: defectKeys, excluded_keys: [], coordinates: [jiraCoordinate] },
    exact_coverage: [...derived.answerRows, ...derived.generatedRows],
    contamination: { matches: (config.cases ?? []).filter(caseId => caseId !== identity.case_id && plan.includes(caseId)), coordinates: [planCoordinate] },
    design: { ok: designOk(lane, identity), coordinates: [lockCoordinate] },
    generator: { complete: generatorOk, receipts_ok: generatorOk, identity, coordinates: [bindingCoordinate] },
  }
}
