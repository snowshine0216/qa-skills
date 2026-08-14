import { mkdir, readFile, writeFile } from 'node:fs/promises'
import { mkdtemp } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { createVersionBundle } from '../../lib/version-bundle.mjs'
import { sha256 } from '../../lib/sha256.mjs'

export const NOW = '2026-08-14T16:00:00.000Z'
export const LATER = '2026-08-15T16:00:00.000Z'
export const FINGERPRINT = sha256('operations-issue-fingerprint')
export const COMMIT = 'aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa'
export const TREE = 'bbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb'

export const MATRIX_PATH = join(
  dirname(fileURLToPath(import.meta.url)),
  '../fixtures/hourly-run-resume-crash-matrix.json',
)
export const CALENDAR_PATH = join(
  dirname(fileURLToPath(import.meta.url)),
  '../fixtures/production-delivery-calendar.json',
)
export const JENKINS_PATH = join(
  dirname(fileURLToPath(import.meta.url)),
  '../../../../../jenkins/customer-defect-triage.Jenkinsfile',
)
export const PLIST_PATH = join(
  dirname(fileURLToPath(import.meta.url)),
  '../../../deploy/com.qa-skills.customer-defect-triage.plist',
)

export const createBundle = (input = {}) => createVersionBundle({
  codeRevision: COMMIT,
  reducerVersion: 'proposal-reducer-v1',
  contractVersion: 'proposal-contract-v1',
  requestedProvider: 'codex',
  requestedModel: 'gpt-5.6-terra',
  requestedReasoning: 'medium',
  ...input,
})

export const tempOutput = (label) => mkdtemp(join(tmpdir(), `cdt-ops-${label}-`))

export const spawnPath = (outputDir, runId) => join(outputDir, 'runs', runId, 'spawn-manifest.json')
export const reportPath = (outputDir, runId) => join(outputDir, 'runs', runId, 'report.json')

export const baseInput = (outputDir, overrides = {}) => ({
  outputDir,
  runId: 'run-2026-08-15T00',
  ownerId: 'run-once',
  pid: 11,
  now: NOW,
  versionBundle: createBundle(),
  projects: ['BCFR', 'BCED', 'BCDA', 'BCVE', 'BCIN'],
  fingerprints: [FINGERPRINT],
  sourceCursor: { watermark: 'src-0' },
  deliveryCursor: { watermark: 'del-0' },
  ...overrides,
})

export const fsDeps = (overrides = {}) => ({
  now: () => NOW,
  isProcessAlive: (pid) => pid === 11,
  ...overrides,
})

export const fakeRuntime = (overrides = {}) => ({
  now: () => NOW,
  isProcessAlive: (pid) => pid === 11,
  currentCommit: () => COMMIT,
  currentTree: () => TREE,
  readText: async (path) => readFile(path, 'utf8').catch(() => null),
  readJson: async (path) => {
    try {
      return JSON.parse(await readFile(path, 'utf8'))
    } catch {
      return null
    }
  },
  writeJson: async (path, value) => {
    await mkdir(dirname(path), { recursive: true })
    await writeFile(path, `${JSON.stringify(value, null, 2)}\n`)
    return value
  },
  ...overrides,
})
