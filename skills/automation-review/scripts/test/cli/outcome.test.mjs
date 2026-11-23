// `outcome add` / `outcome list` over a temp data root (QA_SKILLS_MAIN_ROOT): a real case file and
// a real outcomes.jsonl; the profile lock is the real process mutex.
import { describe, it, expect, beforeEach, afterEach } from 'vitest'
import { existsSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, statSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { createProcessMutex } from '../../../../../lib/processMutex.mjs'
import { validateOutcome } from '../../../../../lib/qa-review/index.mjs'
import { outcomeCommand } from '../../lib/cli/outcome.mjs'
import { outcomesPath } from '../../lib/outcomes/events.mjs'
import { buildHistory } from '../../lib/runstate/history.mjs'
import { handRule } from '../../lib/rules/hand.mjs'
import { PROFILE, caseAt, summaryOf, writeRun } from '../runstate/historyFixtures.mjs'

const RUN = 'reporteditor:2026-11-18'
let root
let kase
beforeEach(() => {
  root = realpathSync(mkdtempSync(join(tmpdir(), 'ar-outcome-')))
  kase = caseAt({ runId: RUN, tcId: 'BCIN-1_01', commit: 'a1b2c3d4' })
  writeRun(root, '2026-11-18', { summary: summaryOf(RUN, [{ kase, cls: 'POSSIBLE PROD', decidedBy: 'llm:c' }]), cases: [kase] })
})
afterEach(() => rmSync(root, { recursive: true, force: true }))

const deps = () => ({ env: { QA_SKILLS_MAIN_ROOT: root }, now: () => new Date('2026-11-19T03:00:00Z') })
const add = (...extra) => outcomeCommand(['add', '--case', kase.caseId, '--event', 'hand-verdict', '--verdict', 'FAIL PRODUCT', '--when', '2026-11-18', ...extra], deps())
const lines = () => readFileSync(outcomesPath(root), 'utf8').split('\n').filter(Boolean).map((l) => JSON.parse(l))

describe('outcome add (a hand check done by a person)', () => {
  it('appends one valid hand-verdict Outcome settling that call (0600), in the person\'s words', async () => {
    const out = await add('--jira', 'BCIN-10526', '--note', 'reproduced on the dev env')
    expect(out).toMatchObject({ exitCode: 0, command: 'outcome add', path: outcomesPath(root), caseId: kase.caseId, event: 'hand-verdict', appended: 1 })
    expect(lines()).toEqual([{
      apiVersion: 'qa-review/v1', kind: 'Outcome', caseKey: kase.caseKey, settles: kase.caseId, event: 'hand-verdict',
      value: { verdict: 'FAIL PRODUCT', when: '2026-11-18', jira: 'BCIN-10526', note: 'reproduced on the dev env' },
      observedAt: '2026-11-19T03:00:00Z', source: { kind: 'person', ref: 'outcome add' },
    }])
    expect(validateOutcome(lines()[0]).ok).toBe(true)
    expect(statSync(outcomesPath(root)).mode & 0o777).toBe(0o600)
  })

  it('the recorded verdict reaches R-HAND through the run history (FAIL PRODUCT + Jira → KNOWN)', async () => {
    await add('--jira', 'BCIN-10526')
    const current = caseAt({ runId: 'reporteditor:2026-11-19', tcId: 'BCIN-1_01', commit: 'a1b2c3d4' })
    const h = await buildHistory({ cases: [current], dataRoot: root, profile: PROFILE, runId: 'reporteditor:2026-11-19' })
    const decision = handRule({ history: h.entries, asOf: '2026-11-19', params: { handWindowDays: 3 } })(current)
    expect(decision).toMatchObject({ class: 'KNOWN', knownRef: 'BCIN-10526', ruleId: 'R-HAND' })
  })

  it('recording the same verdict twice adds nothing', async () => {
    await add()
    expect(await add()).toMatchObject({ exitCode: 0, appended: 0, unchanged: true })
    expect(lines()).toHaveLength(1)
  })

  it('an unknown case, a usage error or an invalid outcomes.jsonl exits 1 and writes nothing', async () => {
    const missing = await outcomeCommand(['add', '--case', `${RUN}:wdio-jenkins:Cluster_WDIO:TC1`, '--event', 'hand-verdict', '--verdict', 'PASS', '--when', '2026-11-18'], deps())
    expect(missing).toMatchObject({ exitCode: 1, command: 'outcome add', error: 'CASE_NOT_FOUND' })
    expect(await outcomeCommand(['add'], deps())).toMatchObject({ exitCode: 1, error: 'USAGE' })
    expect(existsSync(outcomesPath(root))).toBe(false)
    mkdirSync(dirname(outcomesPath(root)), { recursive: true })
    writeFileSync(outcomesPath(root), 'garbage\n')
    expect(await add()).toMatchObject({ exitCode: 1, error: 'INVALID_OUTCOMES' })
    expect(readFileSync(outcomesPath(root), 'utf8')).toBe('garbage\n')
  })

  it('a held profile lock exits 2 and writes nothing', async () => {
    const mutex = createProcessMutex(join(root, 'output/automation-review/reporteditor'), 'automation-review-reporteditor', { lockAttempts: 1, retryMs: 1 })
    let release
    const held = mutex.run(() => new Promise((r) => { release = r }))
    await new Promise((r) => setTimeout(r, 50))
    const out = await add()
    release()
    await held
    expect(out).toMatchObject({ exitCode: 2, error: 'LOCK_HELD' })
    expect(existsSync(outcomesPath(root))).toBe(false)
  })
})

describe('outcome add: the re-render after the append (review 6)', () => {
  const runJson = (state) => writeFileSync(join(root, 'output/automation-review/reporteditor/2026-11-18/run.json'),
    JSON.stringify({ apiVersion: 'automation-review/v1', runId: RUN, profile: 'reporteditor', state }))

  it('a run whose state has no page to refresh: exit 0 with a note, the outcome appended', async () => {
    runJson('decided-by-rules')
    const out = await add()
    expect(out).toMatchObject({ exitCode: 0, appended: 1, note: `run ${RUN} is decided-by-rules: report not re-rendered` })
    expect(lines()).toHaveLength(1)
  })

  it('any throw after the append (here loading the profile) is exit 1 RENDER_FAILED with the outcome kept', async () => {
    runJson('handed-off')
    const out = await outcomeCommand(['add', '--case', kase.caseId, '--event', 'hand-verdict', '--verdict', 'PASS', '--when', '2026-11-18'], { ...deps(), profilesDir: null })
    expect(out).toMatchObject({ exitCode: 1, command: 'outcome add', error: 'RENDER_FAILED', appended: 1 })
    expect(out.errors).toEqual([expect.any(String)])
    expect(lines()).toHaveLength(1)
  })
})

describe('outcome list (read-only)', () => {
  it('lists every event, or one TC\'s', async () => {
    await add()
    expect(await outcomeCommand(['list'], deps())).toMatchObject({ exitCode: 0, command: 'outcome list', exists: true, count: 1, events: [expect.objectContaining({ caseKey: kase.caseKey })] })
    expect(await outcomeCommand(['list', '--tc', 'TC999'], deps())).toMatchObject({ exitCode: 0, count: 0, events: [] })
  })

  it('a missing file lists nothing; an invalid one exits 1', async () => {
    expect(await outcomeCommand(['list'], deps())).toMatchObject({ exitCode: 0, exists: false, count: 0 })
    mkdirSync(dirname(outcomesPath(root)), { recursive: true })
    writeFileSync(outcomesPath(root), 'garbage\n')
    expect(await outcomeCommand(['list'], deps())).toMatchObject({ exitCode: 1, error: 'INVALID_OUTCOMES' })
  })
})
