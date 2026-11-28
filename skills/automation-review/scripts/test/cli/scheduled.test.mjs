// The scheduled.sh helper (T24): `session` builds a session's model, prompt and tools; `log` appends
// one validated schedule-log line; `field` reads JSON fields for bash. Temp data root, fixed clock.
import { spawnSync } from 'node:child_process'
import { existsSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { scheduleFiresPath, scheduleLogPath } from '../../../../../lib/qa-review/dataRoot.mjs'
import { validateScheduleLine } from '../../../../../lib/qa-review/scheduleLog.mjs'
import { NODE_TIMEOUT_MS } from '../../../../../test-support/childTimeouts.mjs'
import { scheduledMain } from '../../lib/cli/scheduled.mjs'
import { PROFILES_DIR } from '../../lib/runstate/loadProfile.mjs'
import { plantFailProduct, profilesWithJira, runFolder } from '../file/readyFixture.mjs'
import { plantFixable } from '../fix/readyFixture.mjs'
import { slug } from '../../../../../lib/qa-review/index.mjs'

const SCRIPTS = join(dirname(fileURLToPath(import.meta.url)), '..', '..')
let root, out
beforeEach(() => {
  root = realpathSync(mkdtempSync(join(tmpdir(), 'ar-scheduled-')))
  out = []
})
afterEach(() => rmSync(root, { recursive: true, force: true }))

const deps = (stdin = '') => ({ env: { QA_SKILLS_MAIN_ROOT: root }, readStdin: async () => stdin, write: (s) => out.push(s), writeErr: () => {} })
const call = (argv, stdin) => scheduledMain(argv, deps(stdin))
const nulFields = () => out.join('').split('\0').slice(0, -1)
const logLines = () => readFileSync(scheduleLogPath(root), 'utf8').split('\n').filter(Boolean).map((l) => JSON.parse(l))
const firesLines = () => readFileSync(scheduleFiresPath(root, 'customapp'), 'utf8').split('\n').filter(Boolean).map((l) => JSON.parse(l))
const plantRun = (folder, state) => {
  const dir = join(root, 'output', 'automation-review', 'customapp', folder)
  mkdirSync(dir, { recursive: true })
  writeFileSync(join(dir, 'run.json'), JSON.stringify({ apiVersion: 'automation-review/v1', runId: `customapp:${folder}`, state, history: [{ state: 'created', at: '2026-11-16T05:31:00Z' }, { state, at: '2026-11-16T06:00:00Z' }] }))
  return dir
}

describe('scheduled session', () => {
  it('A: the pinned model, the prompt filled for a new run, the review tools with the data root', async () => {
    expect(await call(['session', '--profile', 'customapp', '--session', 'A', '--open-run', 'none'])).toBe(0)
    const [model, effort, prompt, ...tools] = nulFields()
    expect(model).toBe('claude-sonnet-5-5')
    expect(effort).toBe('medium')
    expect(prompt).toContain('profile `customapp`')
    expect(prompt).toContain('resume: `none`')
    expect(prompt).toContain('bash skills/automation-review/scripts/run.sh run --profile customapp')
    expect(prompt).toContain(`The data root is \`${root}\``)
    expect(prompt).not.toMatch(/\{\{[A-Z_]+\}\}/)
    const [count, ...rules] = tools
    const allow = rules.slice(0, Number(count))
    expect(allow).toContain(`Edit(/${root}/output/automation-review/customapp/*/judgment/**)`)
    expect(allow).toContain('Agent(automation-review-judge)')
    expect(allow.some((t) => t.includes('hand'))).toBe(false)
    // Checkpoint F R2: A carries the base deny set (secrets, .env, ~/.ssh, ~/.config/gh), not the writers' Bash deny.
    const deny = rules.slice(Number(count))
    expect(deny).toEqual(expect.arrayContaining([`Read(/${root}/output/automation-review/**/hand/secrets/**)`, 'Read(//**/.env*)', 'Read(~/.ssh/**)', 'Read(~/.config/gh/**)']))
    expect(deny).not.toContain('Bash')
  })

  it('A with an open run names it; B names the handed-off run and gets the hand tools', async () => {
    await call(['session', '--profile', 'customapp', '--session', 'A', '--open-run', '/d/run 1'])
    expect(nulFields()[2]).toContain('resume: `/d/run 1`')
    out = []
    expect(await call(['session', '--profile', 'customapp', '--session', 'B', '--run-dir', '/d/run1'])).toBe(0)
    const [, effort, prompt, ...tools] = nulFields()
    expect(effort).toBe('medium')
    expect(prompt).toContain('bash skills/automation-review/scripts/run.sh hand --run /d/run1')
    expect(tools).toEqual(expect.arrayContaining(['Agent(automation-review-hand)', 'Bash(playwright-cli *)']))
  })

  it.each([
    [['session', '--profile', 'customapp', '--session', 'D', '--open-run', 'none']],
    [['session', '--profile', 'customapp', '--session', 'D', '--case', 'customapp:2026-11-18:wdio-jenkins:LibraryHome:TC1']],
    [['session', '--profile', 'customapp', '--session', 'C', '--open-run', 'none']],
    [['session', '--profile', 'customapp', '--session', 'C']],
    [['session', '--profile', 'customapp', '--session', 'A']],
    [['session', '--profile', 'customapp', '--session', 'B']],
    [['session', '--profile', 'nope', '--session', 'A', '--open-run', 'none']],
    [['bogus']],
  ])('%j is exit 1 and prints nothing on stdout', async (argv) => {
    expect(await call(argv)).toBe(1)
    expect(out).toEqual([])
  })
})

// SPEC-actions F4: session C files the approved tickets of the last 30 days, one run.sh file per case.
describe('scheduled session C', () => {
  // Checkpoint F O2: the prompt's case list comes from the same pre-session due.json finish-file reads.
  const dueFile = (fileReady) => {
    const path = join(root, 'due.json')
    writeFileSync(path, JSON.stringify({ exitCode: 0, command: 'schedule due', fileReady }))
    return path
  }
  const readyEntry = (caseId, date) => ({ runId: `customapp:${date}`, runDir: runFolder(root, 'customapp', date), caseId, tcId: caseId.split(':').at(-1), evidence: `hand/${slug(caseId)}/REPRO.md` })
  const callC = (profilesDir, due = dueFile([])) => scheduledMain(['session', '--profile', 'customapp', '--session', 'C', '--due', due], { ...deps(), profilesDir, now: () => new Date('2026-11-20T06:00:00Z') })

  it('the pinned model, a prompt naming each ready case and its files (no command), the file tools and the deny rules', async () => {
    const caseId = plantFailProduct(root, { date: '2026-11-18' })
    const run = runFolder(root, 'customapp', '2026-11-18')
    expect(await callC(profilesWithJira(root, PROFILES_DIR, 'customapp', { project: 'BCIN', issueType: 'Bug' }), dueFile([readyEntry(caseId, '2026-11-18')]))).toBe(0)
    const [model, effort, prompt, count, ...rules] = nulFields()
    expect(model).toBe('claude-sonnet-5-5')
    expect(effort).toBe('medium')
    expect(prompt).toContain('session C, the approved tickets')
    expect(prompt).toContain(`${run}/handoff/jira/${slug(caseId)}.ticket.json`)
    expect(prompt).toContain(`${run}/handoff/jira/${slug(caseId)}.json`)
    expect(prompt).toContain(`${run}/hand/${slug(caseId)}/REPRO.md`)
    expect(prompt).not.toMatch(/\{\{[A-Z_]+\}\}|run\.sh file --run/)
    const allow = rules.slice(0, Number(count))
    expect(allow).toEqual([`Read(/${root}/output/automation-review/customapp/**)`, 'Read(./skills/automation-review/**)', `Edit(/${root}/output/automation-review/customapp/*/handoff/jira/*.ticket.json)`])
    expect(rules.slice(Number(count))).toEqual(expect.arrayContaining(['Bash', 'Read(//**/.env*)', `Read(/${root}/output/automation-review/**/hand/secrets/**)`]))
  })

  it('lists exactly the pre-session due.json cases: one approved after the gate ran is not in the prompt, another profile\'s is dropped (O2)', async () => {
    const early = plantFailProduct(root, { date: '2026-11-17', tc: 'TC1' })
    const late = plantFailProduct(root, { date: '2026-11-18', tc: 'TC2' })
    const foreign = { ...readyEntry('reporteditor:2026-11-18:wdio-jenkins:Menubar:TC9', '2026-11-18'), runId: 'reporteditor:2026-11-18' }
    expect(await callC(profilesWithJira(root, PROFILES_DIR, 'customapp', { project: 'BCIN', issueType: 'Bug' }), dueFile([readyEntry(early, '2026-11-17'), foreign]))).toBe(0)
    const prompt = nulFields()[2]
    expect(prompt).toContain(early)
    expect(prompt).not.toContain(late)
    expect(prompt).not.toContain('TC9')
  })

  it('an unreadable due.json is exit 1 and prints nothing (never a list computed later)', async () => {
    writeFileSync(join(root, 'bad.json'), 'not json')
    expect(await callC(PROFILES_DIR, join(root, 'bad.json'))).toBe(1)
    expect(out).toEqual([])
  })

  it('nothing ready: the prompt says so (scheduled.sh does not start the session then)', async () => {
    expect(await callC(PROFILES_DIR)).toBe(0)
    expect(nulFields()[2]).toContain('Ready cases: none')
  })
})

// SPEC-actions F5: session D fixes ONE approved case (qa-wdio-fix-jobs approved-draft), its exact commands filled.
describe('scheduled session D', () => {
  const callD = (caseId) => scheduledMain(['session', '--profile', 'customapp', '--session', 'D', '--case', caseId], { ...deps(), now: () => new Date('2026-11-20T06:00:00Z') })

  it('the pinned model, a prompt for the one case and its files, Edit rules naming its own worktree and fix folder', async () => {
    const caseId = plantFixable(root, { date: '2026-11-18', approvedAt: '2026-11-19T09:00:00Z' })
    const run = runFolder(root, 'customapp', '2026-11-18')
    const fixDir = `${run}/handoff/fix/${slug(caseId)}`
    const worktree = `${root}/output/automation-review/fix-worktrees/customapp/LibraryHome-TC76714`
    expect(await callD(caseId)).toBe(0)
    const [model, effort, prompt, count, ...rules] = nulFields()
    expect(model).toBe('claude-sonnet-5-5')
    expect(effort).toBe('high')
    expect(prompt).toContain('session D, one approved script fix')
    expect(prompt).toContain(`fresh fix worktree (yours to edit, \`tests/wdio/specs/\` and \`tests/wdio/pageObjects/\` only): \`${worktree}\``)
    expect(prompt).toContain(`${run}/evidence/_consoles/LibraryHome_812.redacted.txt`)
    expect(prompt).toContain(`${fixDir}/work/case.public.json`)
    expect(prompt).toContain('2026-11-19T09:00:00Z')
    expect(prompt).not.toMatch(/\{\{[A-Z_]+\}\}|bash skills\//)
    const allow = rules.slice(0, Number(count))
    expect(allow).toEqual(expect.arrayContaining([`Edit(/${worktree}/tests/wdio/specs/**)`, `Edit(/${fixDir}/work/fix_plan.json)`, `Read(/${run}/**)`]))
    expect(allow.some((r) => r.startsWith('Bash'))).toBe(false)
    expect(rules.slice(Number(count))).toContain(`Edit(/${root}/output/automation-review/fix-worktrees/**/node_modules/**)`)
  })

  it('names the newest hand result of the TC from a later run, and allows reading only its result file and evidence folder', async () => {
    const caseId = plantFixable(root, { date: '2026-11-18', approvedAt: '2026-11-19T09:00:00Z' })
    const later = runFolder(root, 'customapp', '2026-11-19')
    const laterCase = caseId.replace('2026-11-18', '2026-11-19')
    const handSlug = slug(laterCase)
    mkdirSync(join(later, 'hand', handSlug), { recursive: true })
    writeFileSync(join(later, 'run.json'), JSON.stringify({ apiVersion: 'automation-review/v1', runId: 'customapp:2026-11-19', hand: { results: [
      { caseId: laterCase, slug: handSlug, siblings: [{ caseId }], verdict: 'FAIL SCRIPT', when: '2026-11-19', notes: 'the close button moved', status: 'checked' },
    ] } }))
    writeFileSync(join(later, 'hand', `${handSlug}.json`), '{}')
    writeFileSync(join(later, 'hand', handSlug, 'REPRO.md'), '# repro\n')
    expect(await callD(caseId)).toBe(0)
    const [, , prompt, count, ...rules] = nulFields()
    expect(prompt).toContain(`- hand result (the newest hand check of this TC): \`${later}/hand/${handSlug}.json\``)
    expect(prompt).toContain(`REPRO.md: \`${later}/hand/${handSlug}/REPRO.md\``)
    expect(prompt).not.toContain('the close button moved')
    expect(rules.slice(0, Number(count))).toEqual(expect.arrayContaining([`Read(/${later}/hand/${handSlug}.json)`, `Read(/${later}/hand/${handSlug}/**)`]))
    expect(rules.slice(0, Number(count)).filter((r) => r.includes(later))).toHaveLength(2)
  })

  it('a case not in fixReady gets no session (exit 1, nothing printed)', async () => {
    const caseId = plantFixable(root, { date: '2026-11-18' })
    expect(await callD(caseId)).toBe(1)
    expect(out).toEqual([])
  })
})

describe('scheduled log', () => {
  const times = ['--started-at', '2026-11-16T05:30:05Z', '--ended-at', '2026-11-16T06:20:00Z']

  // Reviewer: the C / D line names its case's run even when that run is older than the 20 newest folders.
  it('a C / D line names the ready case\'s run read from its own folder, beyond the 20 newest runs', async () => {
    plantRun('2026-10-25', 're-rendered')
    for (let d = 1; d <= 21; d += 1) plantRun(`2026-11-${String(d).padStart(2, '0')}`, 're-rendered')
    expect(await call(['log', '--profile', 'customapp', '--session', 'D', ...times, '--exit-code', '0', '--open-run-id', 'customapp:2026-10-25'])).toBe(0)
    expect(logLines()[0]).toMatchObject({ session: 'D', runId: 'customapp:2026-10-25', state: 're-rendered' })
  })

  it('a skip: no session, no run, the slot at or before startedAt and the reason', async () => {
    expect(await call(['log', '--profile', 'customapp', '--session', 'none', ...times, '--exit-code', '0', '--skip', '--reason', 'lock-held'])).toBe(0)
    const expected = { slot: '2026-11-16T05:30:00Z', profile: 'customapp', runId: null, session: null, startedAt: '2026-11-16T05:30:05Z', endedAt: '2026-11-16T06:20:00Z', state: 'skipped', exitCode: 0, reason: 'lock-held', trigger: 'terminal' }
    expect(logLines()).toEqual([expected])
    expect(JSON.parse(out.join(''))).toMatchObject({ exitCode: 0, line: expected, path: scheduleLogPath(root) })
  })

  it('--trigger is written on the line (grok-bot), terminal by default', async () => {
    await call(['log', '--profile', 'customapp', '--session', 'none', ...times, '--exit-code', '0', '--skip', '--reason', 'lock-held', '--trigger', 'grok-bot'])
    await call(['log', '--profile', 'customapp', '--session', 'none', ...times, '--exit-code', '0', '--skip', '--reason', 'lock-held'])
    expect(logLines().map((l) => l.trigger)).toEqual(['grok-bot', 'terminal'])
    expect(logLines().every((l) => validateScheduleLine(l).ok)).toBe(true)
  })

  it('a not-due skip is not appended to schedule-log.jsonl: it goes to the profile fire log under logs/sessions', async () => {
    expect(await call(['log', '--profile', 'customapp', '--session', 'none', ...times, '--exit-code', '0', '--skip', '--reason', 'not-due', '--trigger', 'grok-bot'])).toBe(0)
    expect(existsSync(scheduleLogPath(root))).toBe(false)
    expect(firesLines()).toEqual([expect.objectContaining({ reason: 'not-due', state: 'skipped', trigger: 'grok-bot', slot: '2026-11-16T05:30:00Z' })])
    expect(JSON.parse(out.join(''))).toMatchObject({ exitCode: 0, path: scheduleFiresPath(root, 'customapp') })
  })

  it('a disabled skip is logged once per slot; the next fire of the same slot goes to the fire log', async () => {
    const disabled = ['log', '--profile', 'customapp', '--session', 'none', ...times, '--exit-code', '0', '--skip', '--reason', 'disabled']
    await call(disabled)
    await call(disabled)
    expect(logLines().map((l) => l.reason)).toEqual(['disabled'])
    expect(firesLines().map((l) => l.reason)).toEqual(['disabled'])
  })

  it('session A that created a run: its run id and the state it left it at', async () => {
    plantRun('2026-11-13', 're-rendered')
    const dir = plantRun('2026-11-16', 'handed-off')
    await call(['log', '--profile', 'customapp', '--session', 'A', ...times, '--exit-code', '0', '--before-run-id', 'customapp:2026-11-13'])
    expect(logLines()[0]).toMatchObject({ session: 'A', runId: 'customapp:2026-11-16', state: 'handed-off', exitCode: 0 })
    expect(logLines()[0]).not.toHaveProperty('runDir')
    expect(JSON.parse(out.join(''))).toMatchObject({ line: { state: 'handed-off' }, runDir: dir })
  })

  it('session C: the run of the first ready case (--open-run-id) and its state, never a newer run', async () => {
    plantRun('2026-11-13', 're-rendered')
    plantRun('2026-11-16', 'handed-off')
    expect(await call(['log', '--profile', 'customapp', '--session', 'C', ...times, '--exit-code', '0', '--open-run-id', 'customapp:2026-11-13'])).toBe(0)
    expect(logLines()[0]).toMatchObject({ session: 'C', runId: 'customapp:2026-11-13', state: 're-rendered', exitCode: 0 })
    expect(validateScheduleLine(logLines()[0]).ok).toBe(true)
  })

  it('a timed-out session: exitCode null, reason timeout, the run left at its last state', async () => {
    plantRun('2026-11-16', 'awaiting-judgment')
    await call(['log', '--profile', 'customapp', '--session', 'A', ...times, '--exit-code', 'null', '--reason', 'timeout', '--open-run-id', 'customapp:2026-11-16', '--before-run-id', 'customapp:2026-11-16'])
    expect(logLines()[0]).toMatchObject({ runId: 'customapp:2026-11-16', state: 'awaiting-judgment', exitCode: null, reason: 'timeout' })
  })

  it('a session that made no run: skipped, no-run', async () => {
    plantRun('2026-11-13', 're-rendered')
    await call(['log', '--profile', 'customapp', '--session', 'A', ...times, '--exit-code', '1', '--before-run-id', 'customapp:2026-11-13'])
    expect(logLines()[0]).toMatchObject({ session: 'A', runId: null, state: 'skipped', reason: 'no-run', exitCode: 1 })
    expect(validateScheduleLine(logLines()[0]).ok).toBe(true)
  })

  it('a line that does not validate is refused and nothing is appended', async () => {
    expect(await call(['log', '--profile', 'customapp', '--session', 'none', '--started-at', 'yesterday', '--ended-at', '2026-11-16T06:20:00Z', '--exit-code', '0', '--skip', '--reason', 'x'])).toBe(1)
    expect(existsSync(scheduleLogPath(root))).toBe(false)
    expect(JSON.parse(out.join(''))).toMatchObject({ exitCode: 1, error: 'INVALID_SCHEDULE_LINE' })
  })

  it.each([
    [['log', '--profile', 'customapp', '--session', 'A', ...times]],
    [['log', '--profile', 'customapp', '--session', 'X', ...times, '--exit-code', '0']],
    [['log', '--profile', 'customapp', '--session', 'A', ...times, '--exit-code', 'two']],
  ])('%j is a usage error', async (argv) => {
    expect(await call(argv)).toBe(1)
    expect(existsSync(scheduleLogPath(root))).toBe(false)
  })
})

describe('scheduled field', () => {
  it('prints the requested dot paths of the JSON on stdin, NUL-terminated', async () => {
    expect(await call(['field', 'due', 'open.runDir', 'reason'], '{"apiVersion":"automation-review/v1","due":false,"open":null,"reason":"not-due"}\n')).toBe(0)
    expect(nulFields()).toEqual(['false', '', 'not-due'])
  })

  it('stdin that is not JSON is exit 1', async () => {
    expect(await call(['field', 'due'], 'oops')).toBe(1)
  })

  it('the entry point runs as a subprocess (main guard)', () => {
    const r = spawnSync(process.execPath, [join(SCRIPTS, 'scheduled.mjs'), 'field', 'a.b'], { input: '{"a":{"b":7}}', encoding: 'utf8', timeout: NODE_TIMEOUT_MS })
    expect(r.status).toBe(0)
    expect(r.stdout).toBe('7\0')
  })
})
