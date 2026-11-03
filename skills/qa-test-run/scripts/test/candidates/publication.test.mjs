import { afterEach, expect, test } from 'vitest'
import { mkdtempSync, realpathSync, mkdirSync, readFileSync, writeFileSync, rmSync, linkSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { spawnSync } from 'node:child_process'
import { NODE_TIMEOUT_MS } from '../../../../../test-support/childTimeouts.mjs'
import { writeCandidate } from '../../lib/candidates/write.mjs'
import { candidateTable, candidateClock } from '../../../../../lib/qa-plans/results/candidates.mjs'
const roots = [], A = '2026-10-27T00:00:00+00:00', B = '2026-10-28T00:00:00Z'
afterEach(() => roots.splice(0).forEach(root => rmSync(root, { recursive: true, force: true })))
function fixture() {
  const root = realpathSync(mkdtempSync(join(tmpdir(), 'candidate-publication-'))); roots.push(root)
  const runDir = join(root, 'BCIN-1/runs/run-a'), path = join(runDir, 'test-results.md')
  mkdirSync(join(runDir, 'findings/issues'), { recursive: true })
  writeFileSync(path, '## Defect candidates\n| ID | Finding | Severity | Verdict | Reason | Jira |\n| --- | --- | --- | --- | --- | --- |\n\n')
  for (const n of [1, 2]) writeFileSync(join(runDir, `findings/issues/I-${n}.md`), `# I-${n}: synthetic\n- Kind: product (confirmed)\n- Seen: 3 of 3\n`)
  return { root, runDir, path, id: 'DC-1', finding: '[I-1](findings/issues/I-1.md)' }
}
const read = f => readFileSync(f.path, 'utf8')
const table = f => candidateTable({ text: read(f) })
test('invalid computed document never calls the atomic writer, including an unbound legacy row', async () => {
  for (const legacy of [false, true]) {
    const f = fixture()
    if (legacy) writeFileSync(f.path, read(f).replace('\n\n', '\n| DC-1 | [I-1](findings/issues/I-1.md) | | | owner | |\n\n'))
    const before = read(f); let calls = 0
    await expect(writeCandidate({ ...f, changes: { reason: '<!-- masked' } }, { clock: () => A, writeFileAtomic: async () => { calls += 1 } })).rejects.toThrow()
    expect(calls).toBe(0); expect(read(f)).toBe(before)
  }
})
test('real insertion/update/resume retain exact supported reason and authoritative first clock', async () => {
  const f = fixture(), reason = String.raw`owner \| note`
  expect(await writeCandidate({ ...f, changes: { reason } }, { clock: () => A })).toEqual({ written: true })
  expect(table(f).rows[0].reason).toBe(reason)
  const binding = table(f).binding, first = read(f)
  expect(await writeCandidate(f, { clock: () => B })).toEqual({ written: false })
  expect(read(f)).toBe(first)
  const next = '`owner '+String.fromCharCode(92)+'| then ** '+String.fromCharCode(92)+'|'
  expect(await writeCandidate({ ...f, changes: { reason: next, jira: reason, severity: reason } }, { clock: () => B })).toEqual({ written: true })
  expect(table(f).rows[0]).toMatchObject({ reason: next, jira: reason, severity: reason, firstRecordedAt: A })
  expect(table(f).binding).toEqual(binding)
  expect(candidateClock(table(f).rows[0], table(f), 'BCIN-1/run-a').proven).toBe(true)
  await writeCandidate({ ...f, id: 'DC-2', finding: '[I-2](findings/issues/I-2.md)' }, { clock: () => B })
  expect(table(f).rows.map(row => row.firstRecordedAt)).toEqual([A, B])
})
test('rejected inputs, stale writes, hardlinks and failed atomic writer preserve native bytes', async () => {
  const f = fixture(); await writeCandidate(f, { clock: () => A }); const before = read(f)
  for (const override of [{ changes: { reason: 'bad\nline' } }, { changes: { reason: '-->' } }, { changes: { verdict: 'invalid' } }, { expectedText: 'stale' }, { changes: { firstRecordedAt: B } }]) {
    await expect(writeCandidate({ ...f, ...override })).rejects.toThrow(); expect(read(f)).toBe(before)
  }
  await expect(writeCandidate({ ...f, changes: { reason: 'changed' } }, { writeFileAtomic: async () => { throw new Error('INJECTED_ATOMIC_FAILURE') } })).rejects.toThrow('INJECTED_ATOMIC_FAILURE')
  expect(read(f)).toBe(before)
  linkSync(f.path, join(f.root, 'hardlink.md'))
  await expect(writeCandidate(f)).rejects.toThrow('CANDIDATE_UNSAFE_TARGET'); expect(read(f)).toBe(before)
})
test('real CLI accepts JSON backslash-pipe input and rejects caller clocks without publication', { timeout: 2*NODE_TIMEOUT_MS+5000 }, () => {
  const f = fixture(), reason = 'owner `|'+String.fromCharCode(92)+'| note', inputPath = join(f.root, 'operation.json')
  const operation = { root: f.root, runDir: f.runDir, id: f.id, finding: f.finding, changes: { reason } }
  writeFileSync(inputPath, JSON.stringify(operation))
  const run = () => spawnSync(process.execPath, ['skills/qa-test-run/scripts/candidates.mjs', '--input', inputPath], { cwd: process.cwd(), encoding: 'utf8', timeout: NODE_TIMEOUT_MS })
  const result = run(); expect(result.status).toBe(0); expect(JSON.parse(result.stdout).written).toBe(true)
  expect(table(f).rows[0].reason).toBe(reason); const before = read(f)
  writeFileSync(inputPath, JSON.stringify({ ...operation, now: B }))
  expect(run().status).toBe(1); expect(read(f)).toBe(before)
})

test('native combined fields preserve independent once-normalized meanings through insert/update/no-op', async () => {
  const f = fixture(), slash = String.fromCharCode(92)
  const cases = [
    ['owner `|'+slash+'| note', 'owner `|'+slash+'| note'],
    ['*a'+slash+'|* ', '*a'+slash+'|*'],
    ['``a'+slash+'|``a', '`a'+slash+'|`a'],
    ['__ **bold** '+slash+'| __', 'bold '+slash+'|'],
  ]
  for (const [raw, expected] of cases) {
    const result = await writeCandidate({ ...f, severity: 'ignored', changes: { reason: raw, jira: raw, severity: raw } }, { clock: () => A })
    expect(result.written).toBe(true)
    expect(table(f).rows[0]).toMatchObject({ reason: expected, jira: expected, severity: expected, firstRecordedAt: A })
    expect(candidateClock(table(f).rows[0], table(f), 'BCIN-1/run-a').proven).toBe(true)
    const before = read(f)
    expect(await writeCandidate({ ...f, severity: 'ignored' }, { clock: () => B })).toEqual({ written: false })
    expect(read(f)).toBe(before)
  }
})
test.each(['reason', 'jira', 'severity'])('computed masked %s never reaches native atomic publication', async key => {
  const f = fixture(); await writeCandidate(f, { clock: () => A }); const before = read(f); let calls = 0
  await expect(writeCandidate({ ...f, changes: { [key]: '<!-- mask' } }, {
    clock: () => B, writeFileAtomic: async () => { calls += 1 },
  })).rejects.toThrow()
  expect(calls).toBe(0); expect(read(f)).toBe(before)
  expect(table(f).rows[0].firstRecordedAt).toBe(A)
})

test('public insert and update publish mixed fields with exact row order, full binding and clock proof',
  { timeout: 2*NODE_TIMEOUT_MS+5000 }, async () => {
    const raw = 'a*|a** a`__|'+String.fromCharCode(92)+'|_|a*'
    const keys = ['id', 'finding', 'severity', 'verdict', 'reason', 'jira', 'firstRecordedAt']
    const project = rows => rows.map(row => Object.fromEntries(keys.map(key => [key, row[key]])))
    for (const mode of ['insert', 'update']) {
      const f = fixture()
      await writeCandidate(f, { clock: () => A })
      const second = { ...f, id: 'DC-2', finding: '[I-2](findings/issues/I-2.md)' }
      if (mode === 'update') await writeCandidate(second, { clock: () => B })
      const prior = table(f), target = mode === 'insert' ? second : f
      const inputPath = join(f.root, 'mixed-operation.json')
      writeFileSync(inputPath, JSON.stringify({ root: f.root, runDir: f.runDir, id: target.id,
        finding: target.finding, severity: 'ignored', changes: { reason: raw, jira: '` *a* `', severity: '*a* ' } }))
      const started = Date.now()
      const result = spawnSync(process.execPath, ['skills/qa-test-run/scripts/candidates.mjs', '--input', inputPath],
        { cwd: process.cwd(), encoding: 'utf8', timeout: NODE_TIMEOUT_MS })
      const ended = Date.now()
      expect(result.status).toBe(0)
      expect(JSON.parse(result.stdout).written).toBe(true)
      const actual = table(f), clock = mode === 'update' ? A : actual.rows.at(-1).firstRecordedAt
      if (mode === 'insert') {
        expect(Date.parse(clock)).toBeGreaterThanOrEqual(started)
        expect(Date.parse(clock)).toBeLessThanOrEqual(ended)
      }
      const expected = { id: target.id, finding: target.finding, reason: raw, jira: '*a*', severity: '*a*', verdict: '', firstRecordedAt: clock }
      const rows = mode === 'insert' ? [...prior.rows, expected] : prior.rows.map(row => row.id === target.id ? expected : row)
      expect(project(actual.rows)).toEqual(project(rows))
      expect(actual.binding).toEqual(mode === 'update' ? prior.binding : { ...prior.binding,
        rows: { ...prior.binding.rows, [target.id]: { finding: target.finding, firstRecordedAt: clock } } })
      for (const row of actual.rows) expect(candidateClock(row, actual, 'BCIN-1/run-a').proven).toBe(true)
    }
  })
