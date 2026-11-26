// `approve --for jira | fix` on a run past the handoff (SPEC-actions F3 "Clarified"): awaiting-hand and
// re-rendered runs take action approvals (the per-case action gate decides), record them without
// rebuilding handoff/ (hand/ and its manifest untouched), and re-render in place keeping the state
// and this run's hand results. diagnose and hand-action still need a handed-off run.
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { createHash } from 'node:crypto'
import { existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, realpathSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { slug } from '../../../../../lib/qa-review/index.mjs'
import { approveCommand } from '../../lib/cli/approve.mjs'
import { handCommand, handResumeCli } from '../../lib/cli/hand.mjs'
import { runCommand } from '../../lib/cli/runCommand.mjs'
import { approvalsPath } from '../../lib/handoff/io.mjs'
import { verifyHandManifest } from '../../lib/hand/verify.mjs'
import { packWithPriors, pipelineDeps, runDirOf } from './pipelineFixture.mjs'

const RUN = 'reporteditor:2026-11-18'
const PROD = `${RUN}:wdio-jenkins:Menubar:TC85654`
const FIXABLE = `${RUN}:wdio-jenkins:LibraryWeb_Report_DerivedElements:BCIN-152_02`
const PROD_SLUG = slug(PROD)
const PNG = Buffer.from('89504e470d0a1a0a0000000d49484452000000010000000108060000001f15c4890000000d4944415478da63f8ffff3f0005fe02fea7d6a4b30000000049454e44ae426082', 'hex')

let root
let dir
const readJson = (path) => JSON.parse(readFileSync(path, 'utf8'))
const readText = (path) => readFileSync(path, 'utf8')
const sha = (path) => createHash('sha256').update(readFileSync(path)).digest('hex')
const copyPath = () => join(root, 'publish', 'areview-reporteditor-2026-11-18.html')
const deps = () => ({
  ...pipelineDeps(root), packPath: join(root, 'pack.json'), now: () => new Date('2026-11-19T06:00:00Z'),
  stampIo: { stamp: async () => ({ ok: true }), hasSessionStamp: () => false },
})
const approve = (caseId, kind) => approveCommand(['--run', dir, '--case', caseId, '--for', kind, '--note', `owner: ${kind}`], deps())
const approvals = () => (existsSync(approvalsPath(root)) ? readText(approvalsPath(root)).trim().split('\n').map((l) => JSON.parse(l)) : [])
const rowOf = (tc) => readText(join(dir, 'report.html')).split('\n').find((l) => l.startsWith('<tr>') && l.includes(`<td>${tc}</td>`))
const folderHash = (sub) => {
  const base = join(dir, sub)
  const files = readdirSync(base, { recursive: true }).map(String).filter((n) => !n.endsWith('/')).toSorted()
  const h = createHash('sha256')
  files.forEach((n) => { try { h.update(n).update(readFileSync(join(base, n))) } catch { h.update(n) } })
  return h.digest('hex')
}

// The hand agent's FAIL PRODUCT output for TC85654, with its evidence on disk.
const failProduct = () => {
  const at = join(dir, 'hand', PROD_SLUG)
  mkdirSync(at, { recursive: true })
  for (const n of [1, 2, 3]) {
    writeFileSync(join(at, `attempt-${n}.png`), PNG)
    writeFileSync(join(at, `attempt-${n}.json`), JSON.stringify({ n, startedAt: '2026-11-19T06:00:00Z', endedAt: '2026-11-19T06:01:00Z', outcome: 'not-expected', steps: [{ action: 'open the report', url: null, observation: 'Close missing' }] }))
  }
  writeFileSync(join(at, 'REPRO.md'), '1. Open the report\n2. Click File\nExpect: Close is listed\nActual: Close is missing\n')
  const attempts = [1, 2, 3].map((n) => ({ n, outcome: 'not-expected', observation: 'Close missing', screenshot: join(at, `attempt-${n}.png`) }))
  writeFileSync(join(dir, 'hand', `${PROD_SLUG}.json`), JSON.stringify({
    caseId: PROD, verdict: 'FAIL PRODUCT', class: 'PRODUCT', attempts,
    actionsPerformed: [{ step: 2, action: "reportMenubar.clickMenuItem('File')", target: 'File menu' }],
    notes: 'Close is missing every time.', when: '2026-11-19', jira: null,
  }))
}

beforeEach(async () => {
  root = realpathSync(mkdtempSync(join(tmpdir(), 'ar-approve-hand-')))
  const out = await runCommand(['--profile', 'reporteditor'], { ...pipelineDeps(root, { TEST_SPAWN_OUTPUT_MODE: 'materialize' }), packPath: packWithPriors(root) })
  expect(out.state).toBe('handed-off')
  dir = runDirOf(root)
})
afterEach(() => rmSync(root, { recursive: true, force: true }))

describe('approve --for jira on a re-rendered run (the hand check found FAIL PRODUCT)', () => {
  beforeEach(async () => {
    expect((await handCommand(['--run', dir], deps())).state).toBe('awaiting-hand')
    failProduct()
    expect(await handResumeCli(['--run', dir], deps())).toMatchObject({ exitCode: 0, state: 're-rendered' })
  })

  it('records the approval, re-renders "ticket: approved" with the hand results, and leaves the state, hand/ and handoff/ alone', async () => {
    expect(rowOf('TC85654')).toContain('<td>2026-11-19 FAIL PRODUCT</td><td>ticket: awaiting approval</td>')
    const run = readText(join(dir, 'run.json'))
    const [hand, handoff] = [folderHash('hand'), folderHash('handoff')]
    const out = await approve(PROD, 'jira')
    expect(out).toMatchObject({ exitCode: 0, state: 're-rendered', approved: [PROD], for: 'jira', render: { action: 'versioned' } })
    expect(out.publish).toMatchObject({ path: copyPath(), sha256: sha(join(dir, 'report.html')), action: 'replaced' })
    expect(sha(copyPath())).toBe(sha(join(dir, 'report.html')))
    expect(approvals().map((a) => [a.caseId, a.for])).toEqual([[PROD, 'jira']])
    expect(rowOf('TC85654')).toContain('<td>2026-11-19 FAIL PRODUCT</td><td>ticket: approved</td>')
    expect(readText(join(dir, 'run.json'))).toBe(run)
    expect(folderHash('hand')).toBe(hand)
    expect(folderHash('handoff')).toBe(handoff)
    const runJson = readJson(join(dir, 'run.json'))
    expect(verifyHandManifest({ text: readText(join(dir, 'hand', 'manifest.json')), manifest: readJson(join(dir, 'hand', 'manifest.json')), hand: runJson.hand })).toMatchObject({ ok: true, warnings: [] })
    expect(readJson(join(dir, 'review-summary.json')).cases.find((c) => c.caseId === PROD).actions.ticket.state).toBe('approved')
  })

  it('diagnose and hand-action still need a handed-off run', async () => {
    expect(await approve(PROD, 'diagnose')).toMatchObject({ exitCode: 1, error: 'NOT_HANDED_OFF', state: 're-rendered' })
    expect(await approve(PROD, 'hand-action')).toMatchObject({ exitCode: 1, error: 'NOT_HANDED_OFF' })
    expect(approvals()).toEqual([])
  })
})

describe('approve --for fix on an awaiting-hand run', () => {
  it('records the approval and re-renders as the handed-off page; hand-resume then accepts the check and keeps the approval', async () => {
    expect((await handCommand(['--run', dir], deps())).state).toBe('awaiting-hand')
    const run = readText(join(dir, 'run.json'))
    const hand = folderHash('hand')
    const out = await approve(FIXABLE, 'fix')
    expect(out).toMatchObject({ exitCode: 0, state: 'awaiting-hand', approved: [FIXABLE], for: 'fix', publish: { action: 'replaced' } })
    expect(sha(copyPath())).toBe(sha(join(dir, 'report.html')))
    expect(rowOf('BCIN-152_02')).toContain('<td>fix: approved</td>')
    expect(rowOf('TC85654')).toContain('<td></td><td>ticket: pending hand check</td>')
    expect(readText(join(dir, 'run.json'))).toBe(run)
    expect(folderHash('hand')).toBe(hand)
    failProduct()
    // run.json was not written by approve: the next publish (hand-resume's) still passes its checksum check
    expect(await handResumeCli(['--run', dir], deps())).toMatchObject({ exitCode: 0, state: 're-rendered', publish: { action: 'replaced' } })
    expect(sha(copyPath())).toBe(sha(join(dir, 'report.html')))
    expect(rowOf('BCIN-152_02')).toContain('<td>fix: approved</td>')
    expect(rowOf('TC85654')).toContain('<td>2026-11-19 FAIL PRODUCT</td><td>ticket: awaiting approval</td>')
  })
})
