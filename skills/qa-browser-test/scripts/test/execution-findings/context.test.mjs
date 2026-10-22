import { afterEach, expect, it, vi } from 'vitest'
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { captureExecutionFinding } from '../../lib/execution-findings/lifecycle.mjs'
import { readExecutionFindings } from '../../lib/execution-findings/storage.mjs'

import { collectExecutionFindingReport } from '../../lib/run-reporting/executionFindingReports.mjs'

const roots = []
afterEach(async () => { vi.unstubAllEnvs(); await Promise.all(roots.splice(0).map((root) => rm(root, { recursive: true, force: true }))) })
async function fixture() {
  const runDir = await mkdtemp(join(tmpdir(), 'qbt-context-identity-'))
  roots.push(runDir)
  return runDir
}
const finding = (overrides = {}) => ({ category: 'issue', record_id: 'context-claim', title: 'Save failed', observation_id: 'first',
  context: { unit_id: 'observer', build: 'build-1', username: 'author-1', url: 'https://qa.example/Library/app', project: 'Sales Analytics' },
  steps: ['Click Save.'], actual: 'The first failure appeared.', evidence: ['first.png'], ...overrides })

it.each(['build', 'username', 'url', 'object_state'])('does not reuse a recipe when raw %s changes to an identical redacted display', async (field) => {
  const runDir = await fixture()
  const context = { ...finding().context, [field]: field === 'url' ? 'https://qa.example/Library/app/build-1' : `${field}-1` }
  await captureExecutionFinding({ runDir, secrets: ['1', '2'], finding: finding({ context }) })
  const changed = field === 'url' ? 'https://qa.example/Library/app/build-2' : `${field}-2`
  await captureExecutionFinding({ runDir, secrets: ['1', '2'], finding: finding({ observation_id: 'second',
    context: { ...context, [field]: changed }, steps: undefined, actual: undefined, evidence: undefined }) })
  const record = readExecutionFindings(runDir).records[0]
  expect(record.context[field]).toBe(record.history[0].context[field])
  expect(record.history).toHaveLength(2)
  expect(record.history[0].steps).toEqual(['Click Save.'])
  expect(record.steps).toEqual([])
  expect(record.actual).toContain('Unavailable')
  expect(record.evidence).toEqual([])
  expect(record.history[0].context_id).not.toBe(record.history[1].context_id)
  expect(JSON.stringify(record)).not.toContain(`${field}-1`)
  expect(JSON.stringify(record)).not.toContain(`${field}-2`)
})

it('enriches unknown fields and preserves the recipe when known raw context is unchanged', async () => {
  const runDir = await fixture()
  await captureExecutionFinding({ runDir, secrets: ['1', '2'], finding: finding({ context: { build: 'build-1' } }) })
  const retry = finding({ observation_id: 'enriched', context: { build: 'build-1', username: 'author-2' },
    steps: undefined, actual: undefined, evidence: undefined })
  await captureExecutionFinding({ runDir, secrets: ['1', '2'], finding: retry })
  await captureExecutionFinding({ runDir, secrets: ['1', '2'], finding: retry })
  const record = readExecutionFindings(runDir).records[0]
  expect(record.steps).toEqual(['Click Save.'])
  expect(record.actual).toBe('The first failure appeared.')
  expect(record.context.username).toBe('author-[REDACTED]')
  expect(record.history).toHaveLength(2)
  expect(await readFile(join(runDir, record.record_path), 'utf8')).not.toContain('build-1')
})


it('automatically separates raw material contexts with identical display fields', async () => {
  const runDir = await fixture()
  const first = await captureExecutionFinding({ runDir, secrets: ['1', '2'], finding: finding({ record_id: undefined }) })
  const second = await captureExecutionFinding({ runDir, secrets: ['1', '2'], finding: finding({ record_id: undefined,
    observation_id: 'other', context: { ...finding().context, build: 'build-2' } }) })
  expect(first.record_id).not.toBe(second.record_id)
  expect(readExecutionFindings(runDir).records).toHaveLength(2)
})

it('ignores caller context proofs and never treats redacted placeholders as observed raw values', async () => {
  const runDir = await fixture()
  const context_fingerprints = { build: 'a'.repeat(64) }
  await captureExecutionFinding({ runDir, secrets: ['1', '2'], finding: finding({ context_fingerprints }) })
  await captureExecutionFinding({ runDir, secrets: ['1', '2'], finding: finding({ context_fingerprints,
    observation_id: 'other', context: { ...finding().context, build: 'build-2' }, steps: undefined, actual: undefined }) })
  const record = readExecutionFindings(runDir).records[0]
  expect(record.steps).toEqual([])
  expect(record.context_fingerprints.build).not.toBe(context_fingerprints.build)
  const unavailable = await fixture()
  await captureExecutionFinding({ runDir: unavailable, secrets: [], finding: finding({ context: { build: 'build-[REDACTED]' } }) })
  expect(readExecutionFindings(unavailable).records[0].context_fingerprints).toEqual({})
})

it('preserves validated context, observation and case proofs through report redaction', async () => {
  const runDir = await fixture()
  await captureExecutionFinding({ runDir, secrets: ['1'], finding: finding({
    affected_cases: [{ id: 'case-1', name: 'Open Revenue Overview' }],
  }) })
  const stored = readExecutionFindings(runDir).records[0]
  vi.stubEnv('QBT_TEST_PASSWORD', '1')
  const reported = collectExecutionFindingReport(runDir).records[0]
  for (const row of [reported, reported.history[0]]) {
    expect(row.context_fingerprints).toEqual(stored.context_fingerprints)
    expect(row.affected_cases[0].unit_fingerprint).toBe(stored.affected_cases[0].unit_fingerprint)
    expect(row.observation_fingerprint).toBe(stored.observation_fingerprint)
    expect(row.context_id).toBe(stored.context_id)
  }
})

it.each([{ build: 'a'.repeat(63) }, { build: 'A'.repeat(64) }, { arbitrary: 'a'.repeat(64) }, []])('rejects malformed context metadata %j', async (context_fingerprints) => {
  const runDir = await fixture()
  await expect(captureExecutionFinding({ runDir, secrets: [], finding: finding({ context_fingerprints }) })).rejects.toThrow('INVALID_FINDING')
})

it.each(['record', 'history'])('rejects malformed persisted %s context proofs', async (where) => {
  const runDir = await fixture()
  const saved = await captureExecutionFinding({ runDir, secrets: [], finding: finding() })
  const path = join(runDir, saved.record_path.replace('.md', '.json'))
  const record = JSON.parse(await readFile(path, 'utf8'))
  const damaged = { ...(where === 'record' ? record : record.history[0]), context_fingerprints: { build: 'a'.repeat(63) } }
  await writeFile(path, JSON.stringify(where === 'record' ? damaged : { ...record, history: [damaged] }))
  expect(readExecutionFindings(runDir).records).toEqual([])
})


it.each([false, true])('handles legacy context conservatively when its display was redacted: %s', async (ambiguous) => {
  const runDir = await fixture()
  const build = ambiguous ? 'build-[REDACTED]' : 'release-oak'
  const saved = await captureExecutionFinding({ runDir, secrets: [], finding: finding({ context: { build } }) })
  const path = join(runDir, saved.record_path.replace('.md', '.json'))
  const record = JSON.parse(await readFile(path, 'utf8'))
  const { context_fingerprints, ...legacy } = record
  await writeFile(path, JSON.stringify(legacy))
  await captureExecutionFinding({ runDir, secrets: ['1'], finding: finding({ observation_id: 'enriched',
    context: { build: ambiguous ? 'build-1' : build, username: 'author-one' }, steps: undefined, actual: undefined }) })
  const current = readExecutionFindings(runDir).records[0]
  expect(current.steps).toEqual(ambiguous ? [] : ['Click Save.'])
  expect(current.history[0].context.build).toBe(build)
})
