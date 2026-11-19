// The scorecard's I/O edge to the automation-review schedule CLI: execFile with an argument array
// (no shell), a timeout and QA_SKILLS_MAIN_ROOT set to the scorecard's data root, plus the profile
// names. The last block runs the real CLI on a temp data root.
import { mkdtempSync, readFileSync, realpathSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { AREVIEW_RUN, createScheduleRunner, listScheduleProfiles, parseCliOutput, SCHEDULE_TIMEOUT_MS } from '../../lib/ui/scheduleCli.mjs'

describe('parseCliOutput', () => {
  it('the first stdout line is the CLI body, also on exit 1', () => {
    expect(parseCliOutput(null, '{"exitCode":0,"command":"schedule status"}\n')).toEqual({ ok: true, body: { exitCode: 0, command: 'schedule status' } })
    expect(parseCliOutput({ code: 1 }, '{"exitCode":1,"error":"UNKNOWN_PROFILE"}\n')).toEqual({ ok: true, body: { exitCode: 1, error: 'UNKNOWN_PROFILE' } })
  })

  it('a timeout or unreadable output is a runner error', () => {
    expect(parseCliOutput({ killed: true, signal: 'SIGTERM' }, '')).toEqual({ ok: false, error: 'SCHEDULE_CLI_TIMEOUT' })
    expect(parseCliOutput({ code: 2 }, 'boom')).toEqual({ ok: false, error: 'SCHEDULE_CLI_FAILED' })
    expect(parseCliOutput(null, '')).toEqual({ ok: false, error: 'SCHEDULE_CLI_FAILED' })
  })
})

describe('createScheduleRunner', () => {
  it('runs node <automation-review run.mjs> schedule <argv> with no shell, a timeout and the data root', async () => {
    const seen = []
    const execFileImpl = (file, args, options, done) => { seen.push({ file, args, options }); done(null, '{"exitCode":0}\n', '') }
    const run = createScheduleRunner({ root: '/data/root', env: { PATH: '/usr/bin', QA_SKILLS_MAIN_ROOT: '/other' }, execFileImpl })
    expect(await run(['status', '--profile', 'afternoon'])).toEqual({ ok: true, body: { exitCode: 0 } })
    expect(seen).toEqual([{
      file: process.execPath, args: [AREVIEW_RUN, 'schedule', 'status', '--profile', 'afternoon'],
      options: { env: { PATH: '/usr/bin', QA_SKILLS_MAIN_ROOT: '/data/root' }, timeout: SCHEDULE_TIMEOUT_MS, maxBuffer: 1024 * 1024, shell: false },
    }])
    expect(AREVIEW_RUN).toMatch(/skills\/automation-review\/scripts\/run\.mjs$/)
  })
})

describe('listScheduleProfiles', () => {
  it('names the committed automation-review profiles', () => {
    expect(listScheduleProfiles()).toEqual(['afternoon', 'reporteditor'])
  })
})

describe('the real automation-review CLI on a temp data root', () => {
  let root, home
  beforeEach(() => {
    root = realpathSync(mkdtempSync(join(tmpdir(), 'hs-sched-root-')))
    home = realpathSync(mkdtempSync(join(tmpdir(), 'hs-sched-home-')))
  })
  afterEach(() => { rmSync(root, { recursive: true, force: true }); rmSync(home, { recursive: true, force: true }) })

  it('status reads the defaults; set --by scorecard appends a scorecard line under that root', async () => {
    const run = createScheduleRunner({ root, env: { ...process.env, HOME: home } })
    expect(await run(['status', '--profile', 'afternoon'])).toMatchObject({ ok: true, body: { exitCode: 0, settings: { enabled: true, days: ['mon', 'wed', 'fri'], at: '13:30' } } })
    expect(await run(['set', '--profile', 'afternoon', '--disable', '--by', 'scorecard'])).toMatchObject({ ok: true, body: { exitCode: 0, line: { by: 'scorecard', enabled: false } } })
    const lines = readFileSync(join(root, 'output', 'automation-review', 'registry', 'schedule-settings.jsonl'), 'utf8').trim().split('\n').map((l) => JSON.parse(l))
    expect(lines).toMatchObject([{ profile: 'afternoon', enabled: false, by: 'scorecard' }])
  })
})
