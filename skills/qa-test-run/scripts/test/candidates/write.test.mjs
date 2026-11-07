import { afterEach, expect, test } from 'vitest'
import { mkdtempSync, realpathSync, mkdirSync, readFileSync, writeFileSync, rmSync, symlinkSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { writeCandidate } from '../../lib/candidates/write.mjs'
import { candidateTable, candidateClock } from '../../../../../lib/qa-plans/results/candidates.mjs'
const roots = []
afterEach(() => roots.splice(0).forEach(root => rmSync(root, { recursive: true, force: true })))
const A = '2026-10-26T16:00:00Z', B = '2026-10-27T16:00:00Z'
function fixture(rows = '', feature = 'BCIN-1') {
  const root = realpathSync(mkdtempSync(join(tmpdir(), 'candidate-writer-'))); roots.push(root)
  const runDir = join(root, `${feature}/runs/run-a`); mkdirSync(join(runDir, 'findings/issues'), { recursive: true })
  writeFileSync(join(runDir, 'test-results.md'), `Run: invalid\n## Summary\nbroken\n## Defect candidates\n\n| ID | Finding | Severity | Verdict | Reason | Jira |\n| --- | --- | --- | --- | --- | --- |\n${rows}\n\n## Automation candidates\n`)
  for (const n of [1, 2]) writeFileSync(join(runDir, `findings/issues/I-${n}.md`), `# I-${n}: Synthetic defect\n- Kind: product (confirmed)\n- Seen: 3 of 3\n`)
  return { root, runDir }
}
const input = (f, id = 'DC-1', n = 1) => ({ ...f, id, finding: `[I-${n}](findings/issues/I-${n}.md)`, severity: 'P1' })
const read = f => readFileSync(join(f.runDir, 'test-results.md'), 'utf8')
test('real producer insertion clocks survive updates/resume and another candidate insertion', async () => {
  const f = fixture()
  await writeCandidate(input(f), { clock: () => A })
  await writeCandidate(input(f, 'DC-2', 2), { clock: () => B })
  const before = candidateTable({ text: read(f) })
  expect(before.rows.map(row => row.firstRecordedAt)).toEqual([A, B])
  await writeCandidate({ ...input(f), changes: { verdict: 'duplicate', reason: 'Human confirmed', jira: 'BCIN-9' } }, { clock: () => '2026-11-01T00:00:00Z' })
  await writeCandidate(input(f), { clock: () => '2026-11-02T00:00:00Z' })
  const table = candidateTable({ text: read(f) })
  expect(table.rows.map(row => row.firstRecordedAt)).toEqual([A, B])
  expect(table.rows[0]).toMatchObject({ verdict: 'duplicate', reason: 'Human confirmed', jira: 'BCIN-9' })
  expect(candidateClock(table.rows[0], table, 'BCIN-1/run-a')).toMatchObject({ firstRecordedAt: A, proven: true })
})
test('inserting new B cannot retroactively bless a legacy A clock or human cells', async () => {
  const f = fixture('| DC-1 | [I-1](findings/issues/I-1.md) | P1 | real | owner | BCIN-9 |')
  await writeCandidate(input(f, 'DC-2', 2), { clock: () => B })
  await writeCandidate(input(f), { clock: () => A })
  const table = candidateTable({ text: read(f) })
  expect(table.rows[0]).toMatchObject({ firstRecordedAt: '', verdict: 'real', reason: 'owner', jira: 'BCIN-9' })
  expect(candidateClock(table.rows[0], table, 'BCIN-1/run-a')).toMatchObject({ firstRecordedAt: null, proven: false })
  expect(candidateClock(table.rows[1], table, 'BCIN-1/run-a')).toMatchObject({ firstRecordedAt: B, proven: true })
})
test('stale, identity-changing, immutable-clock and nonreproduced writes preserve bytes', async () => {
  const f = fixture(); await writeCandidate(input(f), { clock: () => A }); const original = read(f)
  for (const override of [{ expectedText: 'stale' }, { finding: '[I-2](findings/issues/I-2.md)' }, { changes: { firstRecordedAt: B } }]) {
    await expect(writeCandidate({ ...input(f), ...override })).rejects.toThrow()
    expect(read(f)).toBe(original)
  }
  writeFileSync(join(f.runDir, 'findings/issues/I-2.md'), '# I-2: unconfirmed\n- Kind/state: product (suspected)\n- Seen: 1 of 2\n')
  await expect(writeCandidate(input(f, 'DC-2', 2))).rejects.toThrow()
  expect(read(f)).toBe(original)
})
test('conflicting native clock and unsafe target reject without publication', async () => {
  const f = fixture(); await writeCandidate(input(f), { clock: () => A })
  writeFileSync(join(f.runDir, 'test-results.md'), read(f).replace(`| ${A} |`, `| ${B} |`)); const original = read(f)
  await expect(writeCandidate(input(f))).rejects.toThrow()
  expect(read(f)).toBe(original)
  const g = fixture(); rmSync(join(g.runDir, 'test-results.md')); symlinkSync(join(f.runDir, 'test-results.md'), join(g.runDir, 'test-results.md'))
  await expect(writeCandidate(input(g))).rejects.toThrow()
  expect(read(f)).toBe(original)
})
test('resume and another insertion preserve exact unrelated human cell formatting',async()=>{
 const human='| DC-1 | [I-1](findings/issues/I-1.md) | **P1** | **real** |  owner note  | BCIN-9 |'
 const f=fixture(human)
 await writeCandidate(input(f,'DC-2',2),{clock:()=>B})
 await writeCandidate(input(f),{clock:()=>A})
 expect(read(f)).toContain(human+'  |')
 await writeCandidate({...input(f),changes:{severity:'P2'}},{clock:()=>B})
 expect(read(f)).toContain('| **real** |  owner note  | BCIN-9 |')
})
test('another candidate ID cannot reset the clock for the same tracked finding',async()=>{
 const f=fixture();await writeCandidate(input(f),{clock:()=>A});const before=read(f)
 await expect(writeCandidate({...input(f),id:'DC-2'},{clock:()=>B})).rejects.toThrow()
 expect(read(f)).toBe(before)
})
test('existing-row updates reject multiline cells without changing native bytes',async()=>{
 const f=fixture();await writeCandidate(input(f),{clock:()=>A});const before=read(f)
 await expect(writeCandidate({...input(f),changes:{reason:'owner\n## injected section'}})).rejects.toThrow()
 expect(read(f)).toBe(before)
})
test('a per-platform feature folder binds candidates to its own run', async () => {
  const f = fixture('', 'BCIN-1140-authoring')
  await writeCandidate(input(f), { clock: () => A })
  const table = candidateTable({ text: read(f) })
  expect(table.binding.run).toBe('BCIN-1140-authoring/run-a')
  expect(candidateClock(table.rows[0], table, 'BCIN-1140-authoring/run-a')).toMatchObject({ firstRecordedAt: A, proven: true })
})
test.each(['BCIN-1140-Web', 'BCIN-1140-2', 'BCIN-1140_web', 'BCIN-1140-'])('malformed feature folder %s is not a candidate run', async feature => {
  const f = fixture('', feature)
  await expect(writeCandidate(input(f), { clock: () => A })).rejects.toThrow('CANDIDATE_RUN_REQUIRED')
})
test('a run outside the root or nested deeper is not a candidate run', async () => {
  const f = fixture('', 'BCIN-1140-web')
  await expect(writeCandidate({ ...input(f), root: join(f.root, 'BCIN-1140-web') }, { clock: () => A })).rejects.toThrow('CANDIDATE_RUN_REQUIRED')
  await expect(writeCandidate({ ...input(f), root: join(f.root, 'BCIN-1140-web/runs/run-a/findings') }, { clock: () => A })).rejects.toThrow('CANDIDATE_RUN_REQUIRED')
})
