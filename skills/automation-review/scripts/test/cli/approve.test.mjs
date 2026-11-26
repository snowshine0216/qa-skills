// `approve` and `handoff status` over a real handed-off pipeline run (temp data root, materialized
// judge). Two cases of one cluster carry a hand FAIL PRODUCT verdict (outcomes.jsonl before the run),
// so their diagnose and jira packets wait for the owner.
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, realpathSync, rmSync, statSync, writeFileSync } from 'node:fs'
import { createHash } from 'node:crypto'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { slug } from '../../../../../lib/qa-review/index.mjs'
import { createProcessMutex } from '../../../../../lib/processMutex.mjs'
import { approveCommand, approveLocked, handoffCommand } from '../../lib/cli/approve.mjs'
import { handCommand } from '../../lib/cli/hand.mjs'
import { runCommand } from '../../lib/cli/runCommand.mjs'
import { approvalsPath } from '../../lib/handoff/io.mjs'
import { loadProfile } from '../../lib/runstate/loadProfile.mjs'
import { fakeJenkins, packWithPriors, pipelineDeps, runDirOf } from './pipelineFixture.mjs'

const RUN = 'reporteditor:2026-11-18'
const JOB = 'LibraryWeb_Report_DerivedElements'
const CLUSTER = `${JOB}#23:f29da4a9`
const idOf = (tc, job = JOB) => `${RUN}:wdio-jenkins:${job}:${tc}`
const A = idOf('BCIN-152_04')
const B = idOf('BCIN-152_05')
const PROD = idOf('TC85654', 'Menubar')
const PASSWORD = 'S3cret-Pw-42'

let root
let dir
const readJson = (path) => JSON.parse(readFileSync(path, 'utf8'))
const deps = () => ({ ...pipelineDeps(root), packPath: join(root, 'pack.json') })
const queue = () => readFileSync(join(dir, 'handoff', 'QUEUE.md'), 'utf8')
const rowOf = (target, caseId) => queue().split('\n').find((l) => l.startsWith(`| ${target} |`) && l.includes(`\`${caseId}\``))
const approve = (caseId, kind, extra = []) => approveCommand(['--run', dir, '--case', caseId, '--for', kind, '--note', `owner: ${kind} ${caseId}`, ...extra], deps())
const approvals = () => (existsSync(approvalsPath(root)) ? readFileSync(approvalsPath(root), 'utf8').trim().split('\n').map((l) => JSON.parse(l)) : [])

const handOutcome = (caseId) => JSON.stringify({
  apiVersion: 'qa-review/v1', kind: 'Outcome', caseKey: caseId.slice(RUN.length + 1), settles: null, event: 'hand-verdict',
  value: { verdict: 'FAIL PRODUCT', when: '2026-11-17' }, observedAt: '2026-11-17T08:00:00Z', source: { kind: 'hand', ref: 'test' },
})

// A ticket is needed only for a POSSIBLE PROD call (SPEC-actions F3): this fixture leaves A and B
// undecided, so the jira tests give them the POSSIBLE PROD decision of the Menubar case.
const asPossibleProd = (caseId) => {
  const path = join(dir, 'cases', `${slug(caseId)}.json`)
  const { decision } = readJson(join(dir, 'cases', `${slug(PROD)}.json`))
  writeFileSync(path, JSON.stringify({ ...readJson(path), decision }))
}

beforeEach(async () => {
  root = realpathSync(mkdtempSync(join(tmpdir(), 'ar-approve-')))
  mkdirSync(dirname(approvalsPath(root)), { recursive: true })
  writeFileSync(join(dirname(approvalsPath(root)), 'outcomes.jsonl'), `${handOutcome(A)}\n${handOutcome(B)}\n`)
  const out = await runCommand(['--profile', 'reporteditor'], { ...pipelineDeps(root, { TEST_SPAWN_OUTPUT_MODE: 'materialize' }), packPath: packWithPriors(root) })
  expect(out.state).toBe('handed-off')
  dir = runDirOf(root)
})
afterEach(() => rmSync(root, { recursive: true, force: true }))

describe('approve: waiting → ready in QUEUE.md', () => {
  it('approving a case moves its diagnose packet from waiting to ready; jira and the sibling keep waiting', async () => {
    expect(rowOf('diagnose', A)).toMatch(/\| waiting for Approval for diagnose \|$/)
    const out = await approve(A, 'diagnose')
    expect(out).toMatchObject({ exitCode: 0, command: 'approve', runId: RUN, state: 'handed-off', approved: [A], for: 'diagnose', path: approvalsPath(root) })
    expect(out.packets).toEqual([
      { target: 'diagnose', caseId: A, ready: true, waitingFor: [] },
      { target: 'jira', caseId: A, ready: false, waitingFor: ['owner-approval'] },
    ])
    expect(rowOf('diagnose', A)).toMatch(/\| ready \|$/)
    expect(rowOf('jira', A)).toMatch(/\| waiting for Approval for jira \|$/)
    expect(rowOf('diagnose', B)).toMatch(/\| waiting for Approval for diagnose \|$/)
    expect(approvals()).toEqual([{ apiVersion: 'qa-review/v1', kind: 'Approval', caseId: A, for: 'diagnose', note: `owner: diagnose ${A}`, approvedAt: '2026-11-18T05:00:00Z', by: 'owner' }])
    expect(readJson(join(dir, 'handoff', 'diagnose', `${slug(A)}.json`)).gate.satisfied).toEqual(['hand-product', 'owner-approval'])
    expect(readJson(join(dir, 'run.json'))).toMatchObject({ state: 'handed-off', handoff: { ready: 4, waiting: 3 } })
  })

  it('--cluster approves every caseId of the cluster whose ticket awaits approval, each record naming the cluster (SPEC-actions F3)', async () => {
    asPossibleProd(A)
    asPossibleProd(B)
    const out = await approve(A, 'jira', ['--cluster'])
    expect(out).toMatchObject({ exitCode: 0, approved: [A, B], cluster: CLUSTER })
    expect(out.skipped).toEqual([idOf('BCIN-152_02'), idOf('BCIN-152_06'), idOf('BCIN-152_11')].toSorted().map((caseId) => ({ caseId, state: 'not-needed' })))
    expect(approvals().map((a) => [a.caseId, a.for, a.cluster])).toEqual([A, B].map((id) => [id, 'jira', CLUSTER]))
    expect(rowOf('jira', A)).toMatch(/\| ready \|$/)
    expect(rowOf('jira', B)).toMatch(/\| ready \|$/)
    expect(rowOf('diagnose', A)).toMatch(/waiting/)
  })

  it('an approval with no packet of its target yet is recorded, with a warning', async () => {
    const out = await approve(PROD, 'diagnose')
    expect(out).toMatchObject({ exitCode: 0, approved: [PROD], packets: [{ target: 'qa-test', caseId: PROD, ready: true, waitingFor: [] }] })
    expect(out.warnings).toEqual([`no diagnose packet for ${PROD} yet (diagnose needs a hand-confirmed FAIL PRODUCT verdict); the approval is recorded`])
    expect(approvals()).toHaveLength(1)
  })
})

describe('approve --for jira | fix: gated on the case action state (SPEC-actions F3)', () => {
  const FIXABLE = idOf('BCIN-152_02')

  it('--for fix approves a SCRIPT case awaiting approval; approving it again is refused (approved)', async () => {
    expect(await approve(FIXABLE, 'fix')).toMatchObject({ exitCode: 0, approved: [FIXABLE], for: 'fix' })
    expect(approvals().map((a) => [a.caseId, a.for])).toEqual([[FIXABLE, 'fix']])
    const again = await approve(FIXABLE, 'fix')
    expect(again).toMatchObject({ exitCode: 1, error: 'NOT_APPROVABLE', for: 'fix', actionState: 'approved' })
    expect(again.message).toMatch(/fix state is approved/)
    expect(approvals()).toHaveLength(1)
  })

  it('--for fix approves a proposal-only fix again; the newer approval makes it approved (R1)', async () => {
    expect((await approve(FIXABLE, 'fix')).exitCode).toBe(0)
    mkdirSync(join(dir, 'handoff', 'fix'), { recursive: true })
    writeFileSync(join(dir, 'handoff', 'fix', `${slug(FIXABLE)}.result.json`), JSON.stringify({ status: 'proposal-only', reason: 'only assertion changes', at: '2026-11-18T06:00:00Z' }))
    const later = { ...deps(), now: () => new Date('2026-11-18T07:00:00Z') }
    const again = await approveCommand(['--run', dir, '--case', FIXABLE, '--for', 'fix', '--note', 'owner: try again'], later)
    expect(again).toMatchObject({ exitCode: 0, approved: [FIXABLE], for: 'fix' })
    expect(approvals()).toHaveLength(2)
    expect(readJson(join(dir, 'review-summary.json')).cases.find((c) => c.caseId === FIXABLE).actions.fix).toEqual({ state: 'approved' })
  })

  it('--for fix refuses a POSSIBLE PROD case not hand-checked (not a fix candidate)', async () => {
    const out = await approve(PROD, 'fix')
    expect(out).toMatchObject({ exitCode: 1, error: 'NOT_APPROVABLE', actionState: 'not-needed' })
    expect(approvals()).toEqual([])
  })

  it('--for jira refuses a case without a hand FAIL PRODUCT, naming its ticket state', async () => {
    const out = await approve(PROD, 'jira')
    expect(out).toMatchObject({ exitCode: 1, error: 'NOT_APPROVABLE', for: 'jira', actionState: 'pending-hand' })
    expect(out.message).toMatch(/--for jira needs ticket state awaiting-approval or failed; .* ticket state is pending-hand/)
    expect(approvals()).toEqual([])
  })

  it('refuses a jira / fix approval when outcomes.jsonl is unreadable (a draft PR or a ticket could be hidden); diagnose is not affected', async () => {
    writeFileSync(join(dirname(approvalsPath(root)), 'outcomes.jsonl'), 'garbage\n')
    const out = await approve(FIXABLE, 'fix')
    expect(out).toMatchObject({ exitCode: 1, error: 'INVALID_OUTCOMES', path: join(dirname(approvalsPath(root)), 'outcomes.jsonl') })
    expect(out.errors[0]).toMatch(/^outcomes\.jsonl:L1: not JSON/)
    expect(approvals()).toEqual([])
    expect((await approve(A, 'diagnose')).exitCode).toBe(0)
  })

  it('--for jira approves a hand FAIL PRODUCT case once', async () => {
    asPossibleProd(A)
    expect((await approve(A, 'jira')).exitCode).toBe(0)
    expect(await approve(A, 'jira')).toMatchObject({ exitCode: 1, error: 'NOT_APPROVABLE', actionState: 'approved' })
  })
})

describe('approve re-renders the report (SPEC-actions F3: every writer re-renders)', () => {
  const FIXABLE = idOf('BCIN-152_02')
  const report = () => readFileSync(join(dir, 'report.html'), 'utf8')
  const actionCell = (html, tc) => html.split('\n').find((l) => l.startsWith('<tr>') && l.includes(`<td>${tc}</td>`))

  it('the Action cell moves from awaiting approval to approved at once; the earlier page is kept in versions/', async () => {
    const before = report()
    expect(actionCell(before, 'BCIN-152_02')).toContain('<td>fix: awaiting approval</td>')
    const out = await approve(FIXABLE, 'fix')
    expect(out).toMatchObject({ exitCode: 0, state: 'handed-off', render: { action: 'versioned' } })
    expect(actionCell(report(), 'BCIN-152_02')).toContain('<td>fix: approved</td>')
    expect(readFileSync(join(dir, out.render.previous), 'utf8')).toBe(before)
    const summary = readJson(join(dir, 'review-summary.json'))
    expect(summary.cases.find((c) => c.caseId === FIXABLE).actions.fix).toEqual({ state: 'approved' })
    expect(readJson(join(dir, 'run.json'))).toMatchObject({ state: 'handed-off' })
  })

  it('refreshes the publish copy from the new page (#1266)', async () => {
    const sha = (path) => createHash('sha256').update(readFileSync(path)).digest('hex')
    const copy = join(root, 'publish', 'areview-reporteditor-2026-11-18.html')
    const out = await approve(FIXABLE, 'fix')
    expect(out).toMatchObject({ exitCode: 0, publish: { path: copy, sha256: sha(join(dir, 'report.html')), action: 'replaced' } })
    expect(sha(copy)).toBe(sha(join(dir, 'report.html')))
  })

  it('a publish copy that cannot be written: exit 2 PUBLISH_FAILED, the approval and the new page kept (#1266)', async () => {
    const blocker = join(root, 'not-a-folder')
    writeFileSync(blocker, 'x')
    const base = deps()
    const out = await approveCommand(['--run', dir, '--case', FIXABLE, '--for', 'fix', '--note', 'owner: fix it'], { ...base, env: { ...base.env, AUTOMATION_REVIEW_PUBLISH_DIR: blocker } })
    expect(out).toMatchObject({ exitCode: 2, error: 'PUBLISH_FAILED', publish: { action: 'failed' } })
    expect(readFileSync(approvalsPath(root), 'utf8')).toContain(FIXABLE)
    expect(readJson(join(dir, 'review-summary.json')).cases.find((c) => c.caseId === FIXABLE).actions.fix).toEqual({ state: 'approved' })
  })
})

describe('approve keeps the run-local action files (SPEC-actions F3)', () => {
  it('handoff/jira/** and handoff/fix/** present before approve are byte-identical after', async () => {
    const files = {
      [`jira/${slug(A)}.ticket.json`]: '{"summary":"Total wrong","steps":["1. Open"]}\n',
      [`jira/${slug(A)}.result.json`]: '{"status":"failed","reason":"jira down","at":"2026-11-18T04:00:00Z"}',
      [`fix/${slug(idOf('BCIN-152_02'))}.result.json`]: '{"status":"proposal-only","at":"2026-11-18T04:00:00Z"}',
      'fix/notes/plan.txt': 'plan\n',
    }
    Object.entries(files).forEach(([rel, body]) => {
      mkdirSync(dirname(join(dir, 'handoff', rel)), { recursive: true })
      writeFileSync(join(dir, 'handoff', rel), body)
    })
    expect((await approve(A, 'diagnose')).exitCode).toBe(0)
    Object.entries(files).forEach(([rel, body]) => expect(readFileSync(join(dir, 'handoff', rel), 'utf8')).toBe(body))
    expect(existsSync(join(dir, 'handoff', 'jira', `${slug(A)}.json`))).toBe(true)
  })
})

describe('approve: refusals (nothing written)', () => {
  it('a run that is not handed off yet', async () => {
    writeFileSync(join(dir, 'run.json'), JSON.stringify({ ...readJson(join(dir, 'run.json')), state: 'rendered' }))
    expect(await approve(A, 'diagnose')).toMatchObject({ exitCode: 1, error: 'NOT_HANDED_OFF', state: 'rendered' })
    expect(approvals()).toEqual([])
  })

  it('a caseId of another run, a caseId not in the run, a folder that is not a run, bad usage', async () => {
    expect(await approve(`afternoon:2026-11-18:wdio-jenkins:${JOB}:BCIN-152_04`, 'diagnose')).toMatchObject({ exitCode: 1, error: 'CASE_NOT_IN_RUN' })
    expect(await approve(idOf('BCIN-152_99'), 'diagnose')).toMatchObject({ exitCode: 1, error: 'CASE_NOT_FOUND' })
    expect(await approveCommand(['--run', root, '--case', A, '--for', 'jira', '--note', 'x'], deps())).toMatchObject({ exitCode: 1, error: 'NOT_A_RUN' })
    expect(await approveCommand(['--run', dir], deps())).toMatchObject({ exitCode: 1, error: 'USAGE' })
    expect(approvals()).toEqual([])
  })

  it('an invalid approvals registry exits 1 and changes nothing', async () => {
    writeFileSync(approvalsPath(root), 'garbage\n')
    const before = queue()
    const out = await approve(A, 'diagnose')
    expect(out).toMatchObject({ exitCode: 1, error: 'INVALID_APPROVALS', path: approvalsPath(root) })
    expect(readFileSync(approvalsPath(root), 'utf8')).toBe('garbage\n')
    expect(queue()).toBe(before)
  })

  it('a held profile lock exits 2', async () => {
    const mutex = createProcessMutex(dirname(dir), 'automation-review-reporteditor', { lockAttempts: 1, retryMs: 1 })
    let release
    const held = mutex.run(() => new Promise((r) => { release = r }))
    await new Promise((r) => setTimeout(r, 50))
    const out = await approve(A, 'diagnose')
    release()
    await held
    expect(out).toMatchObject({ exitCode: 2, error: 'LOCK_HELD' })
    expect(approvals()).toEqual([])
  })
})

describe('approve --for hand-action: an open call of an earlier run (Checkpoint D 7)', () => {
  const laterRun = async () => {
    const later = await runCommand(['--profile', 'reporteditor', '--date', '2026-11-19'], { ...pipelineDeps(root, { TEST_SPAWN_OUTPUT_MODE: 'materialize' }), makeJenkinsIo: () => fakeJenkins({ round: 2 }), packPath: join(root, 'pack.json') })
    expect(later.state).toBe('handed-off')
    return later.runDir
  }
  const approveIn = (runDir, caseId, kind) => approveCommand(['--run', runDir, '--case', caseId, '--for', kind, '--note', 'owner: go ahead'], deps())

  it('accepts the open POSSIBLE PROD call of an earlier run, and hand on the later run approves its steps', async () => {
    const later = await laterRun()
    const out = await approveIn(later, PROD, 'hand-action')
    expect(out).toMatchObject({ exitCode: 0, approved: [PROD], for: 'hand-action', state: 'handed-off' })
    expect(approvals().map((a) => [a.caseId, a.for])).toEqual([[PROD, 'hand-action']])
    const stamped = { ...deps(), now: () => new Date('2026-11-19T06:00:00Z'), stampIo: { stamp: async () => ({ ok: true }), hasSessionStamp: () => false } }
    expect((await handCommand(['--run', later], stamped)).state).toBe('awaiting-hand')
    const [request] = readJson(join(later, 'hand', 'manifest.json')).requests
    expect(request.caseId).toBe('reporteditor:2026-11-19:wdio-jenkins:Menubar:TC85654')
    expect(request.audit.approvedSteps).toEqual(request.audit.needsPermission.map((n) => n.step))
  })

  it('refuses an earlier caseId that is not an open call, and any earlier caseId for diagnose or jira', async () => {
    const later = await laterRun()
    expect(await approveIn(later, idOf('BCIN-152_02'), 'hand-action')).toMatchObject({ exitCode: 1, error: 'NOT_AN_OPEN_CALL' })
    expect(await approveIn(later, PROD, 'diagnose')).toMatchObject({ exitCode: 1, error: 'CASE_NOT_IN_RUN' })
    expect(approvals()).toEqual([])
  })
})

describe('approve under the lock (Checkpoint D 8)', () => {
  // approveLocked re-renders the report (SPEC-actions F3), so it needs the real profile.
  const ctxOf = async (run) => ({ runDir: dir, run, dataRoot: root, profile: (await loadProfile('reporteditor')).profile, clock: () => new Date('2026-11-18T05:00:00Z'), deps: deps(), env: deps().env, home: deps().home })
  const args = { run: dir, case: A, for: 'diagnose', note: 'owner: go', cluster: false }

  it('repeats the state check on the run.json read inside the lock', async () => {
    const stale = readJson(join(dir, 'run.json'))
    writeFileSync(join(dir, 'run.json'), JSON.stringify({ ...stale, state: 'awaiting-hand' }))
    expect(await approveLocked(deps(), await ctxOf(stale), args)()).toMatchObject({ exitCode: 1, error: 'NOT_HANDED_OFF' })
    expect(approvals()).toEqual([])
  })

  it('saves from the run re-read inside the lock, never the stale copy', async () => {
    const stale = readJson(join(dir, 'run.json'))
    writeFileSync(join(dir, 'run.json'), JSON.stringify({ ...stale, marker: 'written meanwhile' }))
    expect((await approveLocked(deps(), await ctxOf(stale), args)()).exitCode).toBe(0)
    expect(readJson(join(dir, 'run.json')).marker).toBe('written meanwhile')
  })
})

describe('secrets: only the qa-test markdown carries a password', () => {
  const plant = (caseId) => {
    const path = join(dir, 'cases', `${slug(caseId)}.json`)
    const kase = readJson(path)
    const attempts = kase.attempts.map((a, i) => (i === 0 ? { ...a, message: `${a.message} (login ${PASSWORD})` } : a))
    writeFileSync(path, JSON.stringify({ ...kase, account: { ...kase.account, password: { value: PASSWORD, source: 'console:L1', secret: true } }, attempts }))
  }

  it('after a regeneration no JSON packet, QUEUE.md or non-qa-test markdown holds it; the qa-test markdown is 0600 and fills it', async () => {
    plant(PROD)
    plant(A)
    expect((await approve(A, 'diagnose')).exitCode).toBe(0)
    const targets = readdirSync(join(dir, 'handoff')).filter((t) => !t.endsWith('.md'))
    const files = targets.flatMap((t) => readdirSync(join(dir, 'handoff', t)).map((f) => ({ t, f, text: readFileSync(join(dir, 'handoff', t, f), 'utf8') })))
    const publicFiles = [...files.filter(({ t, f }) => f.endsWith('.json') || t !== 'qa-test'), { t: '', f: 'QUEUE.md', text: queue() }]
    expect(publicFiles.filter(({ text }) => text.includes(PASSWORD)).map(({ t, f }) => `${t}/${f}`)).toEqual([])
    const qa = join(dir, 'handoff', 'qa-test', `${slug(PROD)}.md`)
    expect(readFileSync(qa, 'utf8')).toContain(`/ ${PASSWORD}`)
    expect(statSync(qa).mode & 0o777).toBe(0o600)
    expect(readFileSync(approvalsPath(root), 'utf8')).not.toContain(PASSWORD)
  })
})

describe('handoff status', () => {
  it('prints QUEUE.md in the JSON line, read-only', async () => {
    const before = readFileSync(join(dir, 'run.json'), 'utf8')
    const out = await handoffCommand(['status', '--run', dir], deps())
    expect(out).toMatchObject({ exitCode: 0, command: 'handoff status', runId: RUN, state: 'handed-off', queuePath: join(dir, 'handoff', 'QUEUE.md'), queue: queue() })
    expect(out.handoff).toMatchObject({ packets: 7, ready: 3, waiting: 4 })
    expect(readFileSync(join(dir, 'run.json'), 'utf8')).toBe(before)
  })

  it('a run without a queue yet exits 1; bad usage exits 1', async () => {
    rmSync(join(dir, 'handoff'), { recursive: true })
    expect(await handoffCommand(['status', '--run', dir], deps())).toMatchObject({ exitCode: 1, error: 'NO_QUEUE' })
    expect(await handoffCommand(['send'], deps())).toMatchObject({ exitCode: 1, error: 'USAGE' })
  })
})
