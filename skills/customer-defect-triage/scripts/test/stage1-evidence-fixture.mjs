import { mkdir, readFile, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { mkdtemp } from 'node:fs/promises'
import { createHash } from 'node:crypto'
import { hashSupportActorRegistry } from '../lib/source-approvals.mjs'
import { stage1ArtifactPaths, validateStage1Evidence } from '../lib/stage1-evidence.mjs'
import { STAGE1_VITEST_CONTRACT } from '../lib/stage1-vitest-contract.mjs'

export const COMMIT = '0123456789abcdef0123456789abcdef01234567'
export const STAGE1_PROJECTS = ['BCFR', 'BCED', 'BCDA', 'BCVE', 'BCIN']
const json = (value) => `${JSON.stringify(value, null, 2)}\n`
const vitest = (suites = []) => ({
  success: true,
  numFailedTests: 0,
  numPassedTests: suites.reduce((count, suite) => count + suite.assertions.length, 0),
  numTotalTests: suites.reduce((count, suite) => count + suite.assertions.length, 0),
  startTime: Date.parse('2026-08-09T00:00:01.000Z'),
  testResults: suites.map(({ name, assertions }) => ({ name, assertionResults: assertions.map((fullName) => ({ fullName, status: 'passed' })) })),
})
const suite = (name, assertions) => ({ name, assertions })
const prescribedVitest = (id) => vitest(STAGE1_VITEST_CONTRACT[id].map(({ path, assertions }) => suite(path, assertions)))

const candidate = () => ({
  key: 'BCDA-1', project: 'BCDA', sourceRevision: '2026-08-09T00:00:00.000Z',
  escalated: true, unscheduled: true, supportOnly: false, inTriage: true,
  membershipReason: 'escalated', commentCount: 1, changelogCount: 2,
  excludedProjectCount: 0, candidateCommit: COMMIT,
})

const artifacts = (registry) => {
  const approval = {
    decision: 'approved', registryHash: hashSupportActorRegistry(registry), approvedBy: 'xuyin',
    candidateCommit: COMMIT, approvedAt: '2026-08-09T00:00:00.000Z', activeAccountIds: ['support-1'],
  }
  return {
    'automated/A1/vitest.json': vitest([suite('source-policy.test.mjs', ['one', 'two', 'three', 'four', 'five', 'six'])]),
    'automated/A1/result.json': { commit: COMMIT, excludedProjectAcceptedCount: 0, requiredAssertionIds: ['one', 'two', 'three', 'four', 'five', 'six'] },
    'automated/A2/vitest.json': prescribedVitest('A2'),
    'automated/A3/result.json': {
      schemaVersion: 'customer-defect-triage/source-rebuild-report/v1', commit: COMMIT,
      policyVersions: { new: 'customer-defect-source-v2' }, excludedProjectRecordCount: 0,
      replayMismatchCount: 0, sourceRecordCount: 1,
      generation: 'generations/fixture', artifactHashes: { 'source-records.json': 'a'.repeat(64) },
      highWaterMarks: { sourceRevision: '2026-08-09T00:00:00.000Z', journalLines: 1 },
    },
    'automated/A4/vitest.json': prescribedVitest('A4'),
    'automated/A5/result.json': { commit: COMMIT, allowlistApproved: true, activeSupportAccountCount: 1, registryHash: approval.registryHash, caseStatusLabelFailClosed: true },
    'eyeball/E1/candidate-customer-issues.json': { commit: COMMIT, candidates: [candidate()] },
    'eyeball/E1/reconciliation.json': { commit: COMMIT, generatedAt: '2026-08-09T00:00:01.000Z', issueCount: 1, mismatchCount: 0, excludedProjectCount: 0, projects: STAGE1_PROJECTS, records: [{ issueKey: 'BCDA-1' }] },
    'approvals/support-actor-allowlist.json': approval,
    'approvals/case-status-semantic-decision.json': { decision: 'approved', fieldId: 'customfield_10128', fieldName: 'Case Status', candidateCommit: COMMIT, reviewedAt: '2026-08-09T00:00:00.000Z' },
  }
}

export const readJsonArtifact = async (root, relativePath) =>
  JSON.parse(await readFile(join(root, relativePath), 'utf8'))

export const writeJsonArtifact = async (root, relativePath, value) =>
  writeFile(join(root, relativePath), json(value))

export async function createStage1Fixture() {
  const home = await mkdtemp(join(tmpdir(), 'stage1-evidence-'))
  const root = join(home, 'output/customer-defect-triage/gates/stage-1')
  const registry = { supportActorAccountIds: ['support-1'] }
  const files = artifacts(registry)
  for (const path of stage1ArtifactPaths()) {
    await mkdir(join(root, path, '..'), { recursive: true })
    const content = path.endsWith('.md') ? `commit: ${COMMIT}\nplaceholder\n` : json(files[path])
    await writeFile(join(root, path), content)
  }
  const generation = 'generations/fixture'
  await mkdir(join(root, 'automated/A3', generation), { recursive: true })
  await writeFile(join(root, 'automated/A3/manifest.json'), json({ generation }))
  const sourceRecords = '{"issueKey":"BCDA-1"}\n'
  await writeFile(join(root, 'automated/A3', generation, 'source-records.json'), sourceRecords)
  const a3 = await readJsonArtifact(root, 'automated/A3/result.json')
  await writeJsonArtifact(root, 'automated/A3/result.json', {
    ...a3,
    artifactHashes: { 'source-records.json': createHash('sha256').update(sourceRecords).digest('hex') },
  })
  const candidateJson = await readFile(join(root, 'eyeball/E1/candidate-customer-issues.json'), 'utf8')
  const reconciliationJson = await readFile(join(root, 'eyeball/E1/reconciliation.json'), 'utf8')
  const e1 = `commit: ${COMMIT}\ncandidateJsonSha256: ${createHash('sha256').update(candidateJson).digest('hex')}\nreconciliationJsonSha256: ${createHash('sha256').update(reconciliationJson).digest('hex')}\n`
  await writeFile(join(root, 'eyeball/E1/candidate-customer-issues.md'), e1)
  await writeFile(join(root, 'eyeball/E1/reconciliation.md'), e1)
  const registryPath = join(home, 'registry.json')
  await writeFile(registryPath, json(registry))
  return {
    home,
    root,
    registryPath,
    validate: (directory = root, commit = COMMIT) =>
      validateStage1Evidence(directory, commit, {
        supportRegistryPath: registryPath,
        candidateCommitAuthoredAt: async () => '2026-08-09T00:00:00.000Z',
      }),
  }
}
