// `approve` and `handoff status` over a real handed-off pipeline run (temp data root, materialized
// judge). Two cases of one cluster carry a hand FAIL PRODUCT verdict (outcomes.jsonl before the run),
// so their diagnose and jira packets wait for the owner.
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, realpathSync, rmSync, statSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { slug } from '../../../../../lib/qa-review/index.mjs'
import { createProcessMutex } from '../../../../../lib/processMutex.mjs'
import { approveCommand, handoffCommand } from '../../lib/cli/approve.mjs'
import { runCommand } from '../../lib/cli/runCommand.mjs'
import { approvalsPath } from '../../lib/handoff/io.mjs'
import { packWithPriors, pipelineDeps, runDirOf } from './pipelineFixture.mjs'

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

  it('--cluster approves every caseId of the cluster, each record naming the cluster', async () => {
    const out = await approve(A, 'jira', ['--cluster'])
    const siblings = [idOf('BCIN-152_02'), A, B, idOf('BCIN-152_06'), idOf('BCIN-152_11')].toSorted()
    expect(out).toMatchObject({ exitCode: 0, approved: siblings, cluster: CLUSTER })
    expect(approvals().map((a) => [a.caseId, a.for, a.cluster])).toEqual(siblings.map((id) => [id, 'jira', CLUSTER]))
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
