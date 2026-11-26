// R-DUP end to end (SPEC-duplicates-and-login D1): run → hand (FAIL PRODUCT, no key) → hand-resume,
// then a re-run 5 days later (outside R-HAND's 3-day window) with the same signature and a newer
// Library build (R-CARRY blocked; R-DUP ignores builds): the TC is decided by rule:R-DUP, gets no
// qa-test packet, the next hand check hands nothing for it, and the run line lists the duplicate.
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, realpathSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { slug } from '../../../../../lib/qa-review/index.mjs'
import { approveCommand } from '../../lib/cli/approve.mjs'
import { handCommand, handResumeCli } from '../../lib/cli/hand.mjs'
import { runCommand } from '../../lib/cli/runCommand.mjs'
import { fakeGit } from '../../lib/selftest/fixtureIo.mjs'
import { fakeJenkins, packWithPriors, pipelineDeps, runDirOf } from './pipelineFixture.mjs'

const RUN = 'reporteditor:2026-11-18'
const RERUN = 'reporteditor:2026-11-23'
const KEY = 'wdio-jenkins:Menubar:TC85654'
const PROD = `${RUN}:${KEY}`
const PNG = Buffer.from('89504e470d0a1a0a0000000d49484452000000010000000108060000001f15c4890000000d4944415478da63f8ffff3f0005fe02fea7d6a4b30000000049454e44ae426082', 'hex')

let root
const readJson = (path) => JSON.parse(readFileSync(path, 'utf8'))
const stampIo = { stamp: async () => ({ ok: true }), hasSessionStamp: () => false }
const at = (iso) => () => new Date(iso)
// The test repo did not change between the runs: every git log over the spec paths is empty.
const gitNoChange = () => ({ ...fakeGit(), logPaths: async () => [] })
// The re-run's Menubar console names a newer Library build (same failure, same signature).
const newerBuild = (round = 2) => {
  const base = fakeJenkins({ round })
  return { ...base, console: async (name, n) => (await base.console(name, n)).replace('Library version is: 11.6.1100.01311', 'Library version is: 11.6.1100.01400') }
}

// The hand agent's FAIL PRODUCT output for TC85654 (no Jira key), with its evidence on disk.
const failProduct = (dir) => {
  const s = slug(PROD)
  const evidence = join(dir, 'hand', s)
  mkdirSync(evidence, { recursive: true })
  for (const n of [1, 2, 3]) {
    writeFileSync(join(evidence, `attempt-${n}.png`), PNG)
    writeFileSync(join(evidence, `attempt-${n}.json`), JSON.stringify({ n, startedAt: '2026-11-19T06:00:00Z', endedAt: '2026-11-19T06:01:00Z', outcome: 'not-expected', steps: [{ action: 'open the report', url: null, observation: 'Close missing' }] }))
  }
  writeFileSync(join(evidence, 'REPRO.md'), '1. Open the report\n2. Click File\nExpect: Close is listed\nActual: Close is missing\n')
  const attempts = [1, 2, 3].map((n) => ({ n, outcome: 'not-expected', observation: 'Close missing', screenshot: join(evidence, `attempt-${n}.png`) }))
  writeFileSync(join(dir, 'hand', `${s}.json`), JSON.stringify({
    caseId: PROD, verdict: 'FAIL PRODUCT', class: 'PRODUCT', attempts,
    actionsPerformed: [{ step: 2, action: "reportMenubar.clickMenuItem('File')", target: 'File menu' }],
    notes: 'Close is missing every time.', when: '2026-11-19', jira: null,
  }))
}

// The re-run's hand check has nothing to hand (the duplicate is not selected): it re-renders and exits 0.
const HAND_OK = { exitCode: 0, state: 're-rendered' }

const rerunDeps = () => ({
  ...pipelineDeps(root, { TEST_SPAWN_OUTPUT_MODE: 'materialize' }), packPath: packWithPriors(root),
  now: at('2026-11-23T05:00:00Z'), makeGitIo: gitNoChange, makeJenkinsIo: () => newerBuild(), stampIo,
})

beforeEach(async () => {
  root = realpathSync(mkdtempSync(join(tmpdir(), 'ar-duplicate-')))
  const first = await runCommand(['--profile', 'reporteditor'], { ...pipelineDeps(root, { TEST_SPAWN_OUTPUT_MODE: 'materialize' }), packPath: packWithPriors(root), makeGitIo: gitNoChange, stampIo })
  expect(first.state).toBe('handed-off')
  expect(first.duplicates).toEqual([])
  const dir = runDirOf(root)
  const handDeps = { ...pipelineDeps(root), packPath: join(root, 'pack.json'), now: at('2026-11-19T06:00:00Z'), stampIo }
  expect((await handCommand(['--run', dir], handDeps)).state).toBe('awaiting-hand')
  failProduct(dir)
  expect(await handResumeCli(['--run', dir], handDeps)).toMatchObject({ exitCode: 0, state: 're-rendered' })
})
afterEach(() => rmSync(root, { recursive: true, force: true }))

describe('a re-run within 7 days of a FAIL PRODUCT hand check, same signature', () => {
  it('decides the TC by rule:R-DUP, writes no qa-test packet for it, and lists it in duplicates', async () => {
    const out = await runCommand(['--profile', 'reporteditor'], rerunDeps())
    expect(out).toMatchObject({ exitCode: 0, runId: RERUN, state: 'handed-off' })
    expect(out.duplicates).toEqual([{ caseId: `${RERUN}:${KEY}`, tcId: 'TC85654', of: RUN, ofDate: '2026-11-18', decided: 'POSSIBLE PROD' }])
    const dir = join(root, 'output/automation-review/reporteditor/2026-11-23')
    const kase = readJson(join(dir, 'cases', `${slug(`${RERUN}:${KEY}`)}.json`))
    expect(kase.decision).toMatchObject({ class: 'POSSIBLE PROD', decidedBy: 'rule:R-DUP', rulesFired: ['R-DUP'], handTo: null })
    expect(kase.prose.notes).toMatch(new RegExp(`^Duplicate of ${RUN} \\(2026-11-18, POSSIBLE PROD\\): same signature [0-9a-f]+, hand FAIL PRODUCT on 2026-11-19, no Jira key yet; hand repro skipped\\.$`))
    const packets = existsSync(join(dir, 'handoff', 'qa-test')) ? readdirSync(join(dir, 'handoff', 'qa-test')) : []
    expect(packets.filter((n) => n.includes('TC85654'))).toEqual([])
    expect(readJson(join(dir, 'review-summary.json')).handoff.qaTest).not.toContain(`${RERUN}:${KEY}`)
  })

  it('the duplicate carries the earlier hand FAIL PRODUCT: its ticket awaits approval (not pending-hand)', async () => {
    await runCommand(['--profile', 'reporteditor'], rerunDeps())
    const dir = join(root, 'output/automation-review/reporteditor/2026-11-23')
    const kase = readJson(join(dir, 'cases', `${slug(`${RERUN}:${KEY}`)}.json`))
    expect(kase.hand).toMatchObject({ verdict: 'FAIL PRODUCT', when: '2026-11-19', caseId: PROD, runId: RUN })
    const entry = readJson(join(dir, 'review-summary.json')).cases.find((c) => c.caseId === `${RERUN}:${KEY}`)
    expect(entry.actions.ticket.state).toBe('awaiting-approval')
  })

  it('an approval --for jira on the first run\'s call (approvals match by caseKey) makes the duplicate\'s ticket approved', async () => {
    const first = runDirOf(root)
    const approveDeps = { ...pipelineDeps(root), packPath: join(root, 'pack.json'), now: at('2026-11-20T06:00:00Z'), stampIo }
    expect(await approveCommand(['--run', first, '--case', PROD, '--for', 'jira', '--note', 'file it'], approveDeps)).toMatchObject({ exitCode: 0 })
    await runCommand(['--profile', 'reporteditor'], rerunDeps())
    const dir = join(root, 'output/automation-review/reporteditor/2026-11-23')
    const entry = readJson(join(dir, 'review-summary.json')).cases.find((c) => c.caseId === `${RERUN}:${KEY}`)
    expect(entry.actions.ticket.state).toBe('approved')
  })

  it('the re-run\'s hand check hands nothing for that TC (no packet, no manifest entry)', async () => {
    await runCommand(['--profile', 'reporteditor'], rerunDeps())
    const dir = join(root, 'output/automation-review/reporteditor/2026-11-23')
    const hand = await handCommand(['--run', dir], { ...rerunDeps(), now: at('2026-11-23T06:00:00Z') })
    expect(hand).toMatchObject(HAND_OK)
    const manifest = existsSync(join(dir, 'hand', 'manifest.json')) ? readFileSync(join(dir, 'hand', 'manifest.json'), 'utf8') : ''
    expect(manifest).not.toContain('TC85654')
    expect(JSON.stringify(hand)).not.toContain('TC85654')
  })

  it('a later run does not hand-check the earlier duplicate call as an open call (it was already checked)', async () => {
    await runCommand(['--profile', 'reporteditor'], rerunDeps())
    const third = await runCommand(['--profile', 'reporteditor'], { ...rerunDeps(), makeJenkinsIo: () => newerBuild(3), now: at('2026-11-24T05:00:00Z') })
    expect(third).toMatchObject({ exitCode: 0, runId: 'reporteditor:2026-11-24', state: 'handed-off' })
    const dir = join(root, 'output/automation-review/reporteditor/2026-11-24')
    const hand = await handCommand(['--run', dir], { ...rerunDeps(), now: at('2026-11-24T06:00:00Z') })
    expect(hand).toMatchObject(HAND_OK)
    const manifest = existsSync(join(dir, 'hand', 'manifest.json')) ? readFileSync(join(dir, 'hand', 'manifest.json'), 'utf8') : ''
    expect(manifest).not.toContain('TC85654')
    expect(readJson(join(dir, 'run.json')).hand.notes).toContain(`hand: open call ${RERUN}:${KEY} skipped: already checked (R-DUP)`)
  })
})
