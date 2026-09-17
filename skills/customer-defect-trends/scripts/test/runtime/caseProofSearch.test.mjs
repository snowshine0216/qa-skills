import { mkdtemp, readFile, readdir, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { resolve } from 'node:path'
import { expect, onTestFinished, test } from 'vitest'

const CASES = ['BCIN-6936', 'BCIN-6968', 'BCDA-9507', 'BCDA-8065', 'BCFR-4871', 'BCED-4942']
const ATTEMPTS = ['hypothesis eligibility', 'case proof search', 'action evidence']

function manifest(root) {
  return {
    schemaVersion: 'cdt-stage6-proof-search-proposal/v1',
    status: 'approved',
    stageId: '6',
    caseKeys: CASES,
    mandatoryAttempts: ATTEMPTS,
    allowedRoots: [{ root, files: CASES.map((key) => `${key}.json`) }],
    remoteReads: { allowed: false },
    budget: { maxFiles: 400, maxBytes: 1_000_000, elapsedMsCeiling: 60_000 },
    outputs: ['receipts.json', 'case-dispositions.json', 'discovery-checkpoint.json'],
    dispositionVocabulary: [
      'captured-complete', 'captured-partial', 'unavailable-after-search',
      'not-attempted', 'blocked', 'deferred',
    ],
  }
}

async function setup() {
  const root = await mkdtemp(`${tmpdir()}/cdt-case-proof-`)
  onTestFinished(() => rm(root, { recursive: true, force: true }))
  await Promise.all(CASES.map((key) => writeFile(
    resolve(root, `${key}.json`),
    `${JSON.stringify({ caseKey: key, hypothesis: 'eligible', action: 'proposed', cdaReceipt: null })}\n`,
  )))
  return { root, outputRoot: resolve(root, 'proof-search') }
}

test('case proof search reads only the manifest allowlist through node fs records typed dispositions and never publishes', async () => {
  const { runCaseProofSearch } = await import('../../lib/runtime/caseProofSearch.mjs')
  const fixture = await setup()
  const reads = []
  const trackedRead = async (path) => {
    reads.push(path)
    return readFile(path)
  }

  const dry = await runCaseProofSearch({
    manifest: manifest(fixture.root),
    outputRoot: fixture.outputRoot,
    dryRun: true,
    readFile: trackedRead,
  })
  expect(dry).toMatchObject({ exitCode: 0, dryRun: true, reads: 0 })
  expect(reads).toEqual([])
  expect(await readdir(fixture.outputRoot)).toEqual(['proof-search-plan.json'])

  const run = await runCaseProofSearch({
    manifest: manifest(fixture.root),
    outputRoot: fixture.outputRoot,
    readFile: trackedRead,
  })
  expect(run).toMatchObject({ exitCode: 0, reads: 6 })
  expect(new Set(reads)).toEqual(new Set(CASES.map((key) => resolve(fixture.root, `${key}.json`))))
  expect(run.receipts).toHaveLength(6)
  expect(run.receipts.every((row) => /^[a-f0-9]{64}$/.test(row.sha256))).toBe(true)
  expect(run.dispositions).toHaveLength(CASES.length * ATTEMPTS.length)
  expect(run.dispositions.every((row) => (
    CASES.includes(row.caseKey)
      && ATTEMPTS.includes(row.attemptKind)
      && manifest(fixture.root).dispositionVocabulary.includes(row.disposition)
  ))).toBe(true)
  expect(await readdir(fixture.outputRoot)).toEqual([
    'case-dispositions.json',
    'discovery-checkpoint.json',
    'proof-search-plan.json',
    'receipts.json',
  ])
  await expect(readFile(resolve(fixture.outputRoot, 'CURRENT.json'))).rejects.toThrow()

  const outsideReads = []
  const outside = await runCaseProofSearch({
    manifest: {
      ...manifest(fixture.root),
      allowedRoots: [{ root: fixture.root, files: ['../outside.json'] }],
    },
    outputRoot: resolve(fixture.root, 'invalid'),
    readFile: async (path) => {
      outsideReads.push(path)
      return readFile(path)
    },
  })
  expect(outside).toMatchObject({ exitCode: 2 })
  expect(outsideReads).toEqual([])
})
