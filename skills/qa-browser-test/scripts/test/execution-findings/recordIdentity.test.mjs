import { afterEach, expect, it, vi } from 'vitest'
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { captureExecutionFinding } from '../../lib/execution-findings/lifecycle.mjs'
import { readExecutionFindings } from '../../lib/execution-findings/storage.mjs'
import { collectExecutionFindingReport, formatExecutionFindingReport } from '../../lib/run-reporting/executionFindingReports.mjs'

const roots = []
afterEach(async () => { vi.unstubAllEnvs(); await Promise.all(roots.splice(0).map((root) => rm(root, { recursive: true, force: true }))) })
async function fixture() {
  const runDir = await mkdtemp(join(tmpdir(), 'qbt-record-identity-'))
  roots.push(runDir)
  return runDir
}
const finding = (overrides = {}) => ({ category: 'issue', title: 'Library failed to load', observation_id: 'initial',
  context: { unit_id: 'observer', build: 'build-1' }, affected_cases: [{ id: 'case-1', name: 'Open Revenue Overview' }], ...overrides })

it('reuses the returned automatic ID and resolves related links when short secrets occur in its digest', async () => {
  const runDir = await fixture()
  const secrets = ['0', '1', '2', '3', '4', '5', '6', '7', '8', '9']
  const saved = await captureExecutionFinding({ runDir, secrets, finding: finding() })
  expect(saved.record_id).toMatch(/[0-9]/)
  await captureExecutionFinding({ runDir, secrets, finding: finding({ record_id: saved.record_id, observation_id: 'retry' }) })
  const linked = await captureExecutionFinding({ runDir, secrets, finding: finding({ record_id: 'LINK', category: 'blocker', observation_id: 'blocked',
    related_records: [{ record_id: saved.record_id, category: 'issue', title: 'Library failed to load' }] }) })
  const index = readExecutionFindings(runDir)
  expect(index.records).toHaveLength(2)
  const issue = index.records.find((row) => row.category === 'issue')
  expect(issue.record_id).toBe(saved.record_id)
  expect(issue.history).toHaveLength(2)
  const blocker = index.records.find((row) => row.category === 'blocker')
  expect(blocker.related_records[0].record_id).toBe(saved.record_id)
  expect(await readFile(join(runDir, linked.record_path), 'utf8')).toContain(`../issues/${saved.record_id}.md`)
  vi.stubEnv('QBT_TEST_PASSWORD', secrets[0])
  const report = collectExecutionFindingReport(runDir)
  expect(report.records.find((row) => row.category === 'issue').record_id).toBe(saved.record_id)
  expect(formatExecutionFindingReport(report)).toContain(`execution-findings/issues/${saved.record_id}.md`)
})

it.each(['claim-privatevalue', 'f'.repeat(23) + '0'])('canonicalizes an unacknowledged secret-bearing caller ID %s without exposing it or repeatedly rehashing its returned handle', async (rawId) => {
  const runDir = await fixture()
  const secrets = [rawId]
  const saved = await captureExecutionFinding({ runDir, secrets, finding: finding({ record_id: rawId }) })
  expect(saved.record_id).not.toBe(rawId)
  await captureExecutionFinding({ runDir, secrets, finding: finding({ record_id: saved.record_id, observation_id: 'retry' }) })
  await captureExecutionFinding({ runDir, secrets, finding: finding({ record_id: rawId, observation_id: 'third' }) })
  const index = readExecutionFindings(runDir)
  expect(index.records).toHaveLength(1)
  expect(index.records[0].history).toHaveLength(3)
  expect(JSON.stringify(index)).not.toContain(rawId)
  expect(await readFile(join(runDir, saved.record_path), 'utf8')).not.toContain(rawId)
})

it('keeps a safe explicit caller ID and rejects unsafe reference paths', async () => {
  const runDir = await fixture()
  const saved = await captureExecutionFinding({ runDir, secrets: ['privatevalue'], finding: finding({ record_id: 'safe-claim' }) })
  expect(saved.record_id).toBe('safe-claim')
  await expect(captureExecutionFinding({ runDir, secrets: [], finding: finding({ record_id: '../escape' }) })).rejects.toThrow('INVALID_FINDING')
  await expect(captureExecutionFinding({ runDir, secrets: [], finding: finding({ related_records: [
    { record_id: '../escape', title: 'Invalid link', category: 'issue' },
  ] }) })).rejects.toThrow('INVALID_FINDING')
})


it('resolves a raw secret-bearing related reference to its canonical record after a context change', async () => {
  const runDir = await fixture()
  const secrets = ['privatevalue', '1', '2']
  const saved = await captureExecutionFinding({ runDir, secrets, finding: finding({ record_id: 'claim-privatevalue' }) })
  await captureExecutionFinding({ runDir, secrets, finding: finding({ record_id: saved.record_id, observation_id: 'other-build',
    context: { ...finding().context, build: 'build-2' } }) })
  const linked = await captureExecutionFinding({ runDir, secrets, finding: finding({ record_id: 'linked-claim', category: 'blocker', observation_id: 'blocked',
    related_records: [{ record_id: 'claim-privatevalue', category: 'issue', title: 'Library failed to load' }] }) })
  const records = readExecutionFindings(runDir).records
  expect(records.find((row) => row.record_id === saved.record_id).history).toHaveLength(2)
  expect(records.find((row) => row.record_id === linked.record_id).related_records[0].record_id).toBe(saved.record_id)
  expect(JSON.stringify(records)).not.toContain('privatevalue')
  expect(await readFile(join(runDir, linked.record_path), 'utf8')).toContain(`../issues/${saved.record_id}.md`)
})


it('retains an existing legacy automatic ID for equivalent unredacted context', async () => {
  const runDir = await fixture()
  // Captured by the original schema-v1 identity algorithm for this literal fixture.
  const legacyId = 'b6c0b3d395b17d16d8d3d566'
  const saved = await captureExecutionFinding({ runDir, secrets: [], finding: finding({ record_id: legacyId }) })
  const path = join(runDir, saved.record_path.replace('.md', '.json'))
  const record = JSON.parse(await readFile(path, 'utf8'))
  const { context_fingerprints, ...legacy } = record
  await writeFile(path, JSON.stringify({ ...legacy, context_id: '3662935e099014721a82a04a' }))
  const retry = await captureExecutionFinding({ runDir, secrets: [], finding: finding({ observation_id: 'retry' }) })
  expect(retry.record_id).toBe(legacyId)
  const again = await captureExecutionFinding({ runDir, secrets: [], finding: finding({ observation_id: 'third' }) })
  expect(again.record_id).toBe(legacyId)
  await captureExecutionFinding({ runDir, secrets: [], finding: finding({ observation_id: 'third' }) })
  expect(readExecutionFindings(runDir).records).toHaveLength(1)
  expect(readExecutionFindings(runDir).records[0].history).toHaveLength(3)
})
