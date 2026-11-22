// A real handed-off pipeline run for hand / hand-resume tests (temp data root, materialized judge,
// fake stamps). TC85654 is a POSSIBLE PROD case with its open URL and account resolved (a planted
// password in its case file); BCIN-152_01 is POSSIBLE PROD with an unresolved open URL and account.
import { existsSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { PROFILES_DIR } from '../../lib/runstate/loadProfile.mjs'
import { slug } from '../../../../../lib/qa-review/index.mjs'
import { handCommand, handResumeCli } from '../../lib/cli/hand.mjs'
import { runCommand } from '../../lib/cli/runCommand.mjs'
import { outcomesPath } from '../../lib/outcomes/events.mjs'
import { packWithPriors, pipelineDeps, runDirOf } from '../cli/pipelineFixture.mjs'

export const RUN = 'reporteditor:2026-11-18'
export const PROD = `${RUN}:wdio-jenkins:Menubar:TC85654`
export const OPEN = `${RUN}:wdio-jenkins:LibraryWeb_Report_DerivedElements:BCIN-152_01`
export const PROD_SLUG = slug(PROD)
export const PLANTED = 'Planted-Pw-7781'
export const PNG = Buffer.from('89504e470d0a1a0a0000000d49484452000000010000000108060000001f15c4890000000d4944415478da63f8ffff3f0005fe02fea7d6a4b30000000049454e44ae426082', 'hex')

export const readJson = (path) => JSON.parse(readFileSync(path, 'utf8'))
export const readText = (path) => readFileSync(path, 'utf8')

export const attemptLog = (n, outcome = 'expected') => ({
  n, startedAt: '2026-11-19T06:00:00Z', endedAt: '2026-11-19T06:01:00Z', outcome,
  steps: [{ action: "reportMenubar.clickMenuItem('File')", url: null, observation: 'File menu open' }],
})

const toolsFor = (root, dir, stamps) => {
  const deps = (extra = {}) => ({
    ...pipelineDeps(root), packPath: join(root, 'pack.json'), now: () => new Date('2026-11-19T06:00:00Z'),
    stampIo: { stamp: async (a) => { stamps.push(a); return { ok: true } }, hasSessionStamp: () => false }, ...extra,
  })
  const caseFile = (id) => join(dir, 'cases', `${slug(id)}.json`)
  const editCase = (id, edit) => writeFileSync(caseFile(id), JSON.stringify(edit(readJson(caseFile(id))), null, 2))
  const outcomes = () => (existsSync(outcomesPath(root)) ? readText(outcomesPath(root)).trim().split('\n').filter(Boolean).map((l) => JSON.parse(l)) : [])
  const shots = (attempts = []) => {
    mkdirSync(join(dir, 'hand', PROD_SLUG), { recursive: true })
    for (const n of [1, 2, 3]) writeFileSync(join(dir, 'hand', PROD_SLUG, `attempt-${n}.png`), PNG)
    // SPEC-hand-check F1 "Evidence on disk": a step log per attempt and REPRO.md.
    for (const a of attempts) writeFileSync(join(dir, 'hand', PROD_SLUG, `attempt-${a.n}.json`), JSON.stringify(attemptLog(a.n, a.outcome)))
    writeFileSync(join(dir, 'hand', PROD_SLUG, 'REPRO.md'), '1. Open the report as tqmsuser\n2. Click File\nExpect: Close is listed\nActual: Close is listed (attempt-1.png)\n')
  }
  const agentOutput = (over = {}) => ({
    caseId: PROD, verdict: 'PASS', class: null,
    attempts: [1, 2, 3].map((n) => ({ n, outcome: 'expected', observation: 'File menu lists Close', screenshot: join(dir, 'hand', PROD_SLUG, `attempt-${n}.png`) })),
    actionsPerformed: [{ step: 2, action: "reportMenubar.clickMenuItem('File')", target: 'File menu' }],
    notes: `Logged in with ${PLANTED}; Close is listed every time.`, when: '2026-11-19', jira: null, ...over,
  })
  // A PASS output (with its evidence) of any selected check that performs no scripted action.
  const writeOutputOf = (caseId, over = {}) => {
    const s = slug(caseId)
    mkdirSync(join(dir, 'hand', s), { recursive: true })
    for (const n of [1, 2, 3]) writeFileSync(join(dir, 'hand', s, `attempt-${n}.png`), PNG)
    for (const n of [1, 2, 3]) writeFileSync(join(dir, 'hand', s, `attempt-${n}.json`), JSON.stringify({ ...attemptLog(n), steps: [] }))
    writeFileSync(join(dir, 'hand', s, 'REPRO.md'), '1. Open the report\nExpect: it renders\nActual: it renders (attempt-1.png)\n')
    const attempts = [1, 2, 3].map((n) => ({ n, outcome: 'expected', observation: 'it renders', screenshot: join(dir, 'hand', s, `attempt-${n}.png`) }))
    writeFileSync(join(dir, 'hand', `${s}.json`), JSON.stringify({ caseId, verdict: 'PASS', class: null, attempts, actionsPerformed: [], notes: 'It renders.', when: '2026-11-19', jira: null, ...over }))
  }
  return {
    root, dir, stamps, deps, caseFile, editCase, outcomes, agentOutput, writeOutputOf,
    hand: (extra) => handCommand(['--run', dir], deps(extra)),
    resume: (args = [], extra) => handResumeCli(['--run', dir, ...args], deps(extra)),
    handEvents: () => outcomes().filter((o) => o.event === 'hand-verdict'),
    runJson: () => readJson(join(dir, 'run.json')),
    // evidence false: the screenshots only (no step logs, no REPRO.md: missing evidence).
    writeOutput: (over, { evidence = true } = {}) => {
      const out = agentOutput(over)
      shots(evidence ? out.attempts : [])
      if (!evidence) rmSync(join(dir, 'hand', PROD_SLUG, 'REPRO.md'), { force: true })
      writeFileSync(join(dir, 'hand', `${PROD_SLUG}.json`), JSON.stringify(out))
    },
    secretsDir: join(dir, 'hand', 'secrets'),
    manifestPath: join(dir, 'hand', 'manifest.json'),
    cleanup: () => rmSync(root, { recursive: true, force: true }),
  }
}

/** A fresh handed-off run under a temp data root, with the planted password in TC85654's case file. */
export const createHandRun = async () => {
  const root = realpathSync(mkdtempSync(join(tmpdir(), 'ar-hand-')))
  const out = await runCommand(['--profile', 'reporteditor'], { ...pipelineDeps(root, { TEST_SPAWN_OUTPUT_MODE: 'materialize' }), packPath: packWithPriors(root) })
  if (out.state !== 'handed-off') throw new Error(`fixture run stopped at ${out.state}`)
  const t = toolsFor(root, runDirOf(root), [])
  t.editCase(PROD, (k) => ({ ...k, account: { ...k.account, password: { ...k.account.password, value: PLANTED } } }))
  return t
}

/** A copy of the committed profiles under the run's temp root with reporteditor's hand batch size set; its folder. */
export const profilesWithBatchSize = (root, size) => {
  const dir = join(root, 'profiles')
  mkdirSync(dir, { recursive: true })
  for (const id of ['afternoon', 'reporteditor']) {
    const profile = readJson(join(PROFILES_DIR, `${id}.json`))
    writeFileSync(join(dir, `${id}.json`), JSON.stringify(id === 'reporteditor' ? { ...profile, handCheck: { ...profile.handCheck, maxCases: size } } : profile))
  }
  return dir
}
