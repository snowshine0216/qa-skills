import { afterEach, expect, it, vi } from 'vitest'
import { mkdtemp, readFile, readdir, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { captureExecutionFinding } from '../../lib/execution-findings/lifecycle.mjs'
import { readExecutionFindings } from '../../lib/execution-findings/storage.mjs'
import { collectExecutionFindingReport, formatExecutionFindingReport } from '../../lib/run-reporting/executionFindingReports.mjs'

const roots = []
afterEach(async () => { vi.unstubAllEnvs(); await Promise.all(roots.splice(0).map((root) => rm(root, { recursive: true, force: true }))) })
async function fixture() {
  const runDir = await mkdtemp(join(tmpdir(), 'qbt-domain-metadata-'))
  roots.push(runDir)
  return runDir
}
const finding = (overrides = {}) => ({ category: 'issue', title: 'Library failed to load', observation_id: 'initial',
  context: { unit_id: 'observer', mode: 'normal' }, observation: 'A private value is unavailable.', ...overrides })

it('acknowledges an issue under its correct category folder with a single-letter secret', async () => {
  const runDir = await fixture()
  const saved = await captureExecutionFinding({ runDir, secrets: ['i'], finding: finding() })
  expect(saved.stored).toBe(true)
  const index = readExecutionFindings(runDir)
  expect(index.records).toHaveLength(1)
  expect(index.errors).toEqual([])
  expect(index.records[0].category).toBe('issue')
  expect(await readdir(join(runDir, 'execution-findings/issues'))).toContain(`${saved.record_id}.json`)
  expect(index.records[0].observation).toContain('pr[REDACTED]vate')
})

it('keeps recovered state, original disposition and related categories through capture and report redaction', async () => {
  const runDir = await fixture()
  const saved = await captureExecutionFinding({ runDir, secrets: ['r', 'i'], finding: finding({ state: 'recovered' }) })
  const linked = await captureExecutionFinding({ runDir, secrets: ['r', 'i'], finding: finding({ category: 'excluded_case', original_disposition: 'manual_required',
    observation_id: 'not-dispatched', related_records: [{ record_id: saved.record_id, category: 'issue', title: 'Library failed to load' }] }) })
  const index = readExecutionFindings(runDir)
  expect(index.records.find((row) => row.record_id === saved.record_id).state).toBe('recovered')
  expect(index.unresolved).toBe(1)
  const excluded = index.records.find((row) => row.record_id === linked.record_id)
  expect(excluded.original_disposition).toBe('manual_required')
  expect(excluded.related_records[0].category).toBe('issue')
  expect(await readFile(join(runDir, linked.record_path), 'utf8')).toContain(`../issues/${saved.record_id}.md`)
  vi.stubEnv('QBT_TEST_PASSWORD', 'r')
  vi.stubEnv('QBT_TEST_TOKEN', 'i')
  const report = collectExecutionFindingReport(runDir)
  expect(report.unresolved).toBe(1)
  for (const record of report.records) {
    const stored = index.records.find((row) => row.record_id === record.record_id)
    expect(record.category).toBe(stored.category)
    expect(record.state).toBe(stored.state)
    expect(record.context.mode).toBe('normal')
    expect(record.history[0].category).toBe(stored.category)
  }
  expect(report.records.find((row) => row.record_id === linked.record_id).original_disposition).toBe('manual_required')
})

it('retains edited-plan mode so stored evidence remains checked against its own attempt', async () => {
  const runDir = await fixture()
  const saved = await captureExecutionFinding({ runDir, secrets: ['_'], finding: finding({ context: { unit_id: 'case-one', mode: 'edited_plan',
    source_shard: 'source.md', attempt: 1 }, evidence: ['scenarios/case-one/edited-plan/shards/source/attempts/1/shot.png'] }) })
  expect(readExecutionFindings(runDir).records[0].context.mode).toBe('edited_plan')
  // Re-reading must still enforce the existing edited-plan reference guard.
  const path = join(runDir, saved.record_path.replace('.md', '.json'))
  const { writeFile } = await import('node:fs/promises')
  const record = JSON.parse(await readFile(path, 'utf8'))
  await writeFile(path, JSON.stringify({ ...record, evidence: ['scenarios/case-one/edited-plan/shards/source/attempts/2/shot.png'] }))
  expect(readExecutionFindings(runDir).records).toEqual([])
})

it('scrubs freeform status, mode and disposition text instead of granting it enum authority', async () => {
  const runDir = await fixture()
  await captureExecutionFinding({ runDir, secrets: ['privatevalue'], finding: finding({ state: 'state-privatevalue',
    original_disposition: 'disposition-privatevalue', context: { mode: 'mode-privatevalue' } }) })
  const record = readExecutionFindings(runDir).records[0]
  expect(record.state).toBe('state-[REDACTED]')
  expect(record.original_disposition).toBe('disposition-[REDACTED]')
  expect(record.context.mode).toBe('mode-[REDACTED]')
})


it('emits existing canonical report and related-link targets while scrubbing unsafe URL and free prose', async () => {
  const runDir = await fixture()
  const secrets = ['r', 'i', '1']
  const saved = await captureExecutionFinding({ runDir, secrets, finding: finding({
    context: { mode: 'normal', url: 'https://qa.example/Library/?token=privatevalue' },
  }) })
  await captureExecutionFinding({ runDir, secrets, finding: finding({ category: 'blocker', observation_id: 'blocked',
    related_records: [{ record_id: saved.record_id, category: 'issue', title: 'Library failed to load' }] }) })
  vi.stubEnv('QBT_TEST_PASSWORD', 'r')
  vi.stubEnv('QBT_TEST_TOKEN', 'i')
  vi.stubEnv('QBT_TEST_SECRET', '1')
  const report = collectExecutionFindingReport(runDir)
  expect(report.index_path).toBe('execution-findings/index.md')
  expect(report.schema_version).toBe('qbt-execution-findings-index/v1')
  expect(await readFile(join(runDir, report.index_path), 'utf8')).toContain('Execution findings')
  const markdown = formatExecutionFindingReport(report)
  expect(markdown).not.toContain('privatevalue')
  for (const record of report.records) {
    expect(record.schema_version).toBe('qbt-execution-finding/v1')
    expect(await readFile(join(runDir, record.record_path), 'utf8')).toContain('Observation history')
    expect(markdown).toContain(`](${record.record_path})`)
    for (const related of record.related_records) {
      const target = report.records.find((row) => row.record_id === related.record_id)
      expect(target.category).toBe(related.category)
      expect(markdown).toContain(`](${target.record_path})`)
    }
  }
})

it('retains the recognized reconstruction kind while redacting its freeform provenance context', async () => {
  const runDir = await fixture()
  await captureExecutionFinding({ runDir, secrets: ['r'], finding: finding({ provenance: { kind: 'reconstructed',
    source_path: 'prior.json', source_sha256: 'a'.repeat(64), observation_time: 'Unknown prior time', reconstructed_at: 'Now' } }) })
  const record = readExecutionFindings(runDir).records[0]
  expect(record.provenance.kind).toBe('reconstructed')
  expect(record.provenance.observation_time).not.toContain('prior')
})


it.each(['degraded', 'reference', 'no-result', 'unknown'])('retains the existing progress disposition %s', async (original_disposition) => {
  const runDir = await fixture()
  await captureExecutionFinding({ runDir, secrets: ['e', 'r', 'u'], finding: finding({ original_disposition }) })
  expect(readExecutionFindings(runDir).records[0].original_disposition).toBe(original_disposition)
})

it.each(['open', 'recovered', 'resolved', 'closed'])('retains recognized operational state %s', async (state) => {
  const runDir = await fixture()
  await captureExecutionFinding({ runDir, secrets: ['e', 'r', 'o'], finding: finding({ state }) })
  expect(readExecutionFindings(runDir).records[0].state).toBe(state)
})

it.each(['normal', 'v3', 'edited_plan'])('retains supported execution mode %s', async (mode) => {
  const runDir = await fixture()
  await captureExecutionFinding({ runDir, secrets: ['o', '3', '_'], finding: finding({ context: { mode } }) })
  expect(readExecutionFindings(runDir).records[0].context.mode).toBe(mode)
})
