import { mkdtemp, readFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { runCli } from '../../cli.mjs'
import { sha256 } from '../../lib/sha256.mjs'
import {
  PROJECTS, ROSTER_POLICY, UNIVERSE, runtime, writeHistory, writeSourceManifest,
} from './fixtures.mjs'

const CORPUS_KEYS = [
  'candidateCommit', 'candidateTree', 'projects', 'candidates', 'jiraAsOf',
  'sourcePolicyVersion', 'redactionProfileVersion', 'generations',
]
const CORPUS_CANDIDATE_KEYS = ['candidateName', 'accountId']
const ROSTER_KEYS = [
  'candidateCommit', 'candidateTree', 'corpusManifestSha256', 'processorLedgerSha256',
  'approvedBy', 'approvedAt', 'rosterPolicyVersion', 'registrySha256', 'candidates',
  'eligibleAccountIds',
]
const ROSTER_CANDIDATE_KEYS = [
  'candidateName', 'accountId', 'mappingEvidenceSha256', 'mappingCaveat', 'eligible',
  'managerRestriction', 'availabilityRestriction', 'effectiveFrom', 'effectiveUntil',
  'team', 'domain',
]
const ADJUDICATION_KEYS = [
  'candidateCommit', 'candidateTree', 'corpusManifestSha256', 'processorLedgerSha256',
  'rosterApprovalSha256', 'reductionAt', 'records',
]
const FROZEN_KEYS = [
  'candidateCommit', 'candidateTree', 'corpusManifestSha256', 'processorLedgerSha256',
  'rosterApprovalSha256', 'adjudicationManifestSha256', 'evaluationSha256', 'reviewers',
  'samplingMethod', 'holdoutMethod', 'leakageCheckPass', 'datasetVersion', 'contentSha256',
]

const tempDir = (label) => mkdtemp(join(tmpdir(), `stage4-persist-${label}-`))
const readJson = async (path) => JSON.parse(await readFile(path, 'utf8'))
const exactKeys = (value, names) => expect(Object.keys(value).sort()).toEqual([...names].sort())

const seedOwner = async (dir) => {
  const fixture = await writeHistory(dir)
  const source = await writeSourceManifest(dir)
  const researched = await runCli([
    'research-owner-history', '--fixture', fixture, '--projects', PROJECTS,
    '--source-manifest', source, '--output-dir', dir,
  ], runtime)
  expect(researched.exitCode).toBe(0)
  const roster = join(dir, 'final-eligible-roster.json')
  const rostered = await runCli([
    'review-owner-roster', '--candidate-universe', UNIVERSE, '--roster-policy', ROSTER_POLICY,
    '--corpus-manifest', join(dir, 'corpus', 'corpus-manifest.json'),
    '--processor-ledger', join(dir, 'processor', 'raw-pre-roster-processor-evidence.jsonl'),
    '--approved-by', 'xuyin', '--output', roster,
  ], runtime)
  expect(rostered.exitCode).toBe(0)
  const adjudication = join(dir, 'adjudication', 'adjudication-manifest.json')
  const adjudicated = await runCli([
    'adjudicate-owner-ground-truth', '--read-only',
    '--corpus-manifest', join(dir, 'corpus', 'corpus-manifest.json'),
    '--processor-ledger', join(dir, 'processor', 'raw-pre-roster-processor-evidence.jsonl'),
    '--roster-approval', roster, '--reviewer', 'xuyin', '--output', adjudication,
  ], runtime)
  expect(adjudicated.exitCode).toBe(0)
  const frozen = join(dir, 'frozen', 'frozen-evaluation-manifest.json')
  const froze = await runCli([
    'freeze-owner-evaluation',
    '--corpus-manifest', join(dir, 'corpus', 'corpus-manifest.json'),
    '--adjudication-manifest', adjudication, '--roster-approval', roster,
    '--reviewer', 'xuyin', '--output', frozen,
  ], runtime)
  expect(froze.exitCode).toBe(0)
  return {
    corpus: join(dir, 'corpus', 'corpus-manifest.json'),
    ledger: join(dir, 'processor', 'raw-pre-roster-processor-evidence.jsonl'),
    roster,
    adjudication,
    frozen,
    measurements: join(dirname(adjudication), 'measurements.json'),
  }
}

describe('Stage 4 persist documents', () => {
  it('writes exact sealed key sets and file-bound roster hashes', async () => {
    const paths = await seedOwner(await tempDir('keys'))
    const [corpus, roster, adjudication, frozen, rosterBytes, adjudicationBytes] = await Promise.all([
      readJson(paths.corpus),
      readJson(paths.roster),
      readJson(paths.adjudication),
      readJson(paths.frozen),
      readFile(paths.roster, 'utf8'),
      readFile(paths.adjudication, 'utf8'),
    ])
    const measurements = await readJson(paths.measurements)

    exactKeys(corpus, CORPUS_KEYS)
    corpus.candidates.forEach((row) => exactKeys(row, CORPUS_CANDIDATE_KEYS))
    exactKeys(roster, ROSTER_KEYS)
    roster.candidates.forEach((row) => exactKeys(row, ROSTER_CANDIDATE_KEYS))
    exactKeys(adjudication, ADJUDICATION_KEYS)
    exactKeys(frozen, FROZEN_KEYS)
    expect(adjudication.rosterApprovalSha256).toBe(sha256(rosterBytes))
    expect(frozen.rosterApprovalSha256).toBe(sha256(rosterBytes))
    expect(frozen.adjudicationManifestSha256).toBe(sha256(adjudicationBytes))
    expect(Array.isArray(measurements)).toBe(true)
    expect(measurements.length).toBeGreaterThan(0)
    expect(Object.hasOwn(adjudication, 'measurements')).toBe(false)
  })
})
