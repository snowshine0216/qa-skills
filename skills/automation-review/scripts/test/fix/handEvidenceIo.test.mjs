// readHandEvidence (fix/handEvidenceIo.mjs) on a real temp data root: the newest hand result of the case's caseKey
// across the profile's runs of the hand window, read from each run's run.json hand.results; its result file must
// exist; REPRO.md is named only when it exists.
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { mkdirSync, mkdtempSync, realpathSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { slug } from '../../../../../lib/qa-review/index.mjs'
import { readHandEvidence } from '../../lib/fix/handEvidenceIo.mjs'

const KEY = 'wdio-jenkins:LibraryWeb_Report_UndoRedo:TC97485_18'
let root
const runDir = (folder) => join(root, 'output', 'automation-review', 'reporteditor', folder)

const plantRun = (folder, results, { repro = true, resultFile = true } = {}) => {
  const dir = runDir(folder)
  mkdirSync(join(dir, 'hand'), { recursive: true })
  writeFileSync(join(dir, 'run.json'), JSON.stringify({ apiVersion: 'automation-review/v1', runId: `reporteditor:${folder}`, hand: { results } }))
  for (const r of results) {
    if (resultFile) writeFileSync(join(dir, 'hand', `${r.slug}.json`), JSON.stringify({ kind: 'HandResult', caseId: r.caseId, verdict: r.verdict }))
    if (repro) {
      mkdirSync(join(dir, 'hand', r.slug), { recursive: true })
      writeFileSync(join(dir, 'hand', r.slug, 'REPRO.md'), '# repro\n')
    }
  }
  return dir
}
const handResult = (folder, verdict, notes, siblings = []) => {
  const caseId = `reporteditor:${folder}:${KEY}`
  return { caseId, slug: slug(caseId), siblings: siblings.map((s) => ({ caseId: s })), verdict, when: folder.slice(0, 10), notes, status: 'checked' }
}

beforeEach(() => {
  root = realpathSync(mkdtempSync(join(tmpdir(), 'ar-fix-hand-')))
})
afterEach(() => rmSync(root, { recursive: true, force: true }))

describe('readHandEvidence', () => {
  it('the run\'s own hand result, with its REPRO.md and evidence folder', async () => {
    const dir = plantRun('2026-11-21-2', [handResult('2026-11-21-2', 'FAIL SCRIPT', 'the 9th undo restores Top=5')])
    const s = slug(`reporteditor:2026-11-21-2:${KEY}`)
    expect(await readHandEvidence(root, `reporteditor:2026-11-21-2:${KEY}`)).toEqual({
      runId: 'reporteditor:2026-11-21-2', runDir: dir, caseId: `reporteditor:2026-11-21-2:${KEY}`, slug: s,
      verdict: 'FAIL SCRIPT', when: '2026-11-21', notes: 'the 9th undo restores Top=5',
      result: join(dir, 'hand', `${s}.json`), folder: join(dir, 'hand', s), repro: join(dir, 'hand', s, 'REPRO.md'),
    })
  })

  it('a newer sibling run\'s hand result of the same caseKey wins over the run\'s own older one', async () => {
    plantRun('2026-11-21', [handResult('2026-11-21', 'INCONCLUSIVE (unresolved openUrl)', 'no open step')])
    plantRun('2026-11-21-2', [handResult('2026-11-21-2', 'FAIL SCRIPT', 'the 9th undo restores Top=5', [`reporteditor:2026-11-21:${KEY}`])], { repro: false })
    plantRun('2026-10-01', [handResult('2026-10-01', 'PASS', 'outside the window')])
    expect(await readHandEvidence(root, `reporteditor:2026-11-21:${KEY}`)).toMatchObject({
      runId: 'reporteditor:2026-11-21-2', verdict: 'FAIL SCRIPT', notes: 'the 9th undo restores Top=5', repro: null,
    })
  })

  it('a run whose hand result file is missing is passed over for the next newest', async () => {
    plantRun('2026-11-20', [handResult('2026-11-20', 'FAIL SCRIPT', 'older')])
    plantRun('2026-11-21', [handResult('2026-11-21', 'PASS', 'no file')], { resultFile: false })
    expect(await readHandEvidence(root, `reporteditor:2026-11-21:${KEY}`)).toMatchObject({ runId: 'reporteditor:2026-11-20', notes: 'older' })
  })

  it('null without a hand result of the caseKey (no run.json, other TCs only) or for a malformed caseId', async () => {
    mkdirSync(runDir('2026-11-19'), { recursive: true })
    plantRun('2026-11-21', [{ ...handResult('2026-11-21', 'PASS', 'x'), caseId: 'reporteditor:2026-11-21:wdio-jenkins:Other:TC1', slug: slug('reporteditor:2026-11-21:wdio-jenkins:Other:TC1') }])
    expect(await readHandEvidence(root, `reporteditor:2026-11-21:${KEY}`)).toBeNull()
    expect(await readHandEvidence(root, 'not-a-case')).toBeNull()
  })
})
