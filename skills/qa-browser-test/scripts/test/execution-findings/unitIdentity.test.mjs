import { afterEach, expect, it, vi } from 'vitest'
import { mkdtemp, readFile, readdir, rm, stat, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { captureExecutionFinding } from '../../lib/execution-findings/lifecycle.mjs'
import { readExecutionFindings } from '../../lib/execution-findings/storage.mjs'
import { findingsForUnit, findingsPauseUnit, readExecutionHandoff, readExecutorHandoff } from '../../lib/execution-findings/resume.mjs'
import { collectExecutionFindingReport, executionFindingsForUnit } from '../../lib/run-reporting/executionFindingReports.mjs'

const roots = []
afterEach(async () => { vi.unstubAllEnvs(); await Promise.all(roots.splice(0).map((root) => rm(root, { recursive: true, force: true }))) })
const finding = (unitId, observation = 'save-error') => ({ category: 'issue', title: 'Revenue Overview Save timed out',
  observation_id: observation, context: { unit_id: unitId }, affected_cases: [{ id: unitId, name: 'Save Revenue Overview' }] })
async function fixture() {
  const root = await mkdtemp(join(tmpdir(), 'qbt-safe-unit-'))
  roots.push(root)
  return root
}

it.each(['case-1', 'scenario-1--Library-Report--authoring', 'case-1--edited-shard'])('retains canonical resume and report association for redacted unit %s', async (unitId) => {
  const runDir = await fixture()
  vi.stubEnv('QBT_TEST_PASSWORD', '1')
  const saved = await captureExecutionFinding({ runDir, finding: finding(unitId), secrets: ['1'] })
  const handoff = await readExecutionHandoff({ runDir })
  expect(findingsForUnit(handoff, unitId)).toHaveLength(1)
  expect(findingsForUnit(handoff, 'unrelated-unit')).toEqual([])
  const report = collectExecutionFindingReport(runDir)
  expect(executionFindingsForUnit(report, unitId).records).toHaveLength(1)
  const linked = { ...finding('unrelated-unit'), record_id: saved.record_id }
  await captureExecutionFinding({ runDir, finding: linked, secrets: ['1'] })
  await captureExecutionFinding({ runDir, finding: finding(unitId), secrets: ['1'] })
  const records = readExecutionFindings(runDir).records
  expect(records[0].history).toHaveLength(2)
  expect(findingsForUnit({ records }, unitId)).toHaveLength(1)
  expect(findingsForUnit({ records }, 'unrelated-unit')).toHaveLength(1)
  expect(JSON.stringify(records)).not.toContain(unitId)
})

it('keeps a redacted capture hold until the same unit retries its preserved observation', async () => {
  const runDir = await fixture()
  await writeFile(join(runDir, 'execution-findings'), 'temporarily unavailable')
  await expect(captureExecutionFinding({ runDir, finding: finding('case-1'), secrets: ['1'] })).rejects.toThrow('EXECUTION_FINDINGS_CAPTURE_PAUSED')
  await rm(join(runDir, 'execution-findings'))
  await expect(readExecutorHandoff({ runDir, selected: [{ id: 'case-1' }] })).rejects.toThrow('EXECUTION_FINDINGS_CAPTURE_PAUSED')
  await expect(readExecutorHandoff({ runDir, selected: [{ id: 'case-2' }] })).resolves.toBeDefined()
  await captureExecutionFinding({ runDir, finding: finding('case-2'), secrets: ['1'] })
  await captureExecutionFinding({ runDir, finding: finding('case-1', 'different-observation'), secrets: ['1'] })
  expect(findingsPauseUnit(await readExecutionHandoff({ runDir }), 'case-1')).toBe(true)
  const noticeDir = join(runDir, 'control/execution-findings-failures')
  const notices = await readdir(noticeDir)
  expect(await readFile(join(noticeDir, notices[0]), 'utf8')).not.toContain('case-1')
  await captureExecutionFinding({ runDir, finding: finding('case-1'), secrets: ['1'] })
  await expect(readExecutorHandoff({ runDir, selected: [{ id: 'case-1' }] })).resolves.toBeDefined()
  expect(readExecutionFindings(runDir).failures).toEqual([])
})


it('retains each named case when one observation has distinct IDs with the same redacted display', async () => {
  const runDir = await fixture()
  const saved = await captureExecutionFinding({ runDir, secrets: ['1', '2'], finding: {
    category: 'issue', title: 'Library failed to load', observation_id: 'same-outage', context: { unit_id: 'observer' },
    affected_cases: [{ id: 'case-1', name: 'Open Revenue Overview' }, { id: 'case-2', name: 'Open Profit Overview' }],
    observation: 'One outage prevents two named cases',
  } })
  expect(saved.stored).toBe(true)
  const { records } = readExecutionFindings(runDir)
  const names = ['Open Revenue Overview', 'Open Profit Overview']
  expect(records[0].affected_cases.map((row) => row.name)).toEqual(names)
  expect(records[0].history[0].affected_cases.map((row) => row.name)).toEqual(names)
  const report = collectExecutionFindingReport(runDir)
  for (const id of ['case-1', 'case-2']) {
    expect(findingsForUnit({ records }, id)).toHaveLength(1)
    expect(executionFindingsForUnit(report, id).records[0].affected_cases.map((row) => row.name)).toEqual(names)
  }
  for (const path of [saved.record_path, saved.record_path.replace('.md', '.json'), 'execution-findings/index.md', 'execution-findings/index.json']) {
    const body = await readFile(join(runDir, path), 'utf8')
    for (const name of names) expect(body).toContain(name)
    expect(body).not.toMatch(/case-[12]/)
    expect((await stat(join(runDir, path))).mode & 0o777).toBe(0o600)
  }
})


it('preserves distinct cases and historical names across linked observations and canonical case updates', async () => {
  const runDir = await fixture()
  const observe = (id, name, observation_id, record_id) => captureExecutionFinding({ runDir, secrets: ['1', '2'], finding: {
    category: 'issue', title: 'Library failed to load', observation_id, record_id, context: { unit_id: 'observer' },
    affected_cases: [{ id, name }], observation: 'One outage prevents the named case',
  } })
  const first = await observe('case-1', 'Open Revenue Overview', 'initial', 'library-outage')
  await observe('case-2', 'Open Profit Overview', 'additional', first.record_id)
  await observe('case-1', 'Reopen Revenue Overview', 'retry', first.record_id)
  await observe('case-1', 'Reopen Revenue Overview', 'retry', first.record_id)
  const { records } = readExecutionFindings(runDir)
  expect(records[0].affected_cases.map((row) => row.name)).toEqual(['Reopen Revenue Overview', 'Open Profit Overview'])
  expect(records[0].history).toHaveLength(3)
  expect(records[0].history[0].affected_cases.map((row) => row.name)).toEqual(['Open Revenue Overview'])
  expect(records[0].history[1].affected_cases.map((row) => row.name)).toEqual(['Open Revenue Overview', 'Open Profit Overview'])
  for (const id of ['case-1', 'case-2']) expect(executionFindingsForUnit(collectExecutionFindingReport(runDir), id).records).toHaveLength(1)
  const body = await readFile(join(runDir, first.record_path), 'utf8')
  const history = body.split('## Observation history')[1]
  expect(history).toContain('Open Revenue Overview')
  expect(history).toContain('Open Profit Overview')
  expect(history).toContain('Reopen Revenue Overview')
  expect(JSON.stringify(records)).not.toMatch(/case-[12]/)
})


it.each(['a'.repeat(63), 'a'.repeat(65), 'G'.repeat(64), 7])('rejects malformed per-case identity metadata: %s', async (unit_fingerprint) => {
  const runDir = await fixture()
  await expect(captureExecutionFinding({ runDir, secrets: [], finding: { ...finding('case-one'),
    affected_cases: [{ id: 'case-one', name: 'Save Revenue Overview', unit_fingerprint }] } })).rejects.toThrow('INVALID_FINDING')
  expect(readExecutionFindings(runDir).records).toEqual([])
})

it('computes identity from canonical IDs instead of trusting caller-supplied digests', async () => {
  const runDir = await fixture()
  const forged = 'a'.repeat(64)
  await captureExecutionFinding({ runDir, secrets: ['1', '2'], finding: { ...finding('observer'),
    affected_cases: [{ id: 'case-1', name: 'Open Revenue Overview', unit_fingerprint: forged },
      { id: 'case-2', name: 'Open Profit Overview', unit_fingerprint: forged }] } })
  const record = readExecutionFindings(runDir).records[0]
  expect(record.affected_cases).toHaveLength(2)
  expect(new Set(record.affected_cases.map((row) => row.unit_fingerprint)).size).toBe(2)
  for (const row of record.affected_cases) {
    expect(row.unit_fingerprint).toMatch(/^[a-f0-9]{64}$/)
    expect(row.unit_fingerprint).not.toBe(forged)
  }
})

async function legacyCases(runDir, cases) {
  const saved = await captureExecutionFinding({ runDir, secrets: [], finding: {
    ...finding('observer'), record_id: 'legacy-outage', affected_cases: cases,
  } })
  const path = join(runDir, saved.record_path.replace('.md', '.json'))
  const record = JSON.parse(await readFile(path, 'utf8'))
  const withoutIdentity = (rows) => rows.map(({ id, name }) => ({ id, name }))
  await writeFile(path, JSON.stringify({ ...record, affected_cases: withoutIdentity(cases),
    history: record.history.map((row) => ({ ...row, affected_cases: withoutIdentity(cases) })) }))
  return saved
}

it('deduplicates a legacy unredacted canonical ID when a later capture updates the case name', async () => {
  const runDir = await fixture()
  await legacyCases(runDir, [{ id: 'case-one', name: 'Open Revenue Overview' }])
  await captureExecutionFinding({ runDir, secrets: [], finding: { ...finding('observer', 'retry'), record_id: 'legacy-outage',
    affected_cases: [{ id: 'case-one', name: 'Reopen Revenue Overview' }] } })
  const record = readExecutionFindings(runDir).records[0]
  expect(record.affected_cases.map((row) => row.name)).toEqual(['Reopen Revenue Overview'])
  expect(record.history[0].affected_cases.map((row) => row.name)).toEqual(['Open Revenue Overview'])
})

it('retains ambiguous legacy redacted cases without claiming their original identity was recovered', async () => {
  const runDir = await fixture()
  await legacyCases(runDir, [{ id: 'case-[REDACTED]', name: 'Open Revenue Overview' },
    { id: 'case-[REDACTED]', name: 'Open Profit Overview' }])
  await captureExecutionFinding({ runDir, secrets: ['1'], finding: { ...finding('observer', 'retry'), record_id: 'legacy-outage',
    affected_cases: [{ id: 'case-1', name: 'Reopen Revenue Overview' }] } })
  const record = readExecutionFindings(runDir).records[0]
  expect(record.affected_cases.map((row) => row.name)).toEqual(['Open Revenue Overview', 'Open Profit Overview', 'Reopen Revenue Overview'])
  expect(record.affected_cases.slice(0, 2).every((row) => row.unit_fingerprint === undefined)).toBe(true)
  expect(record.affected_cases[2].unit_fingerprint).toMatch(/^[a-f0-9]{64}$/)
})


it.each(['record', 'history'])('rejects malformed persisted %s case identity metadata', async (where) => {
  const runDir = await fixture()
  const saved = await captureExecutionFinding({ runDir, secrets: [], finding: finding('case-one') })
  const path = join(runDir, saved.record_path.replace('.md', '.json'))
  const record = JSON.parse(await readFile(path, 'utf8'))
  const target = where === 'record' ? record : record.history[0]
  const invalid = { ...target.affected_cases[0], unit_fingerprint: 'f'.repeat(63) }
  const damaged = { ...target, affected_cases: [invalid] }
  await writeFile(path, JSON.stringify(where === 'record' ? damaged : { ...record, history: [damaged] }))
  const read = readExecutionFindings(runDir)
  expect(read.records).toEqual([])
  expect(read.errors).toEqual([{ category: 'issue', code: 'EXECUTION_FINDINGS_UNREADABLE' }])
})
