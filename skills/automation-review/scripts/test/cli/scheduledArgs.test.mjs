// argv parsing of the scheduled.sh helper (T24). Pure.
import { describe, expect, it } from 'vitest'
import { parseScheduledArgs } from '../../lib/cli/scheduledArgs.mjs'

describe('parseScheduledArgs', () => {
  it('session A / B', () => {
    expect(parseScheduledArgs(['session', '--profile', 'afternoon', '--session', 'A', '--open-run', 'none'])).toEqual({ ok: true, verb: 'session', args: { profile: 'afternoon', session: 'A', openRun: 'none' } })
    expect(parseScheduledArgs(['session', '--profile', 'afternoon', '--session', 'B', '--run-dir', '/r'])).toMatchObject({ ok: true, args: { session: 'B', runDir: '/r' } })
  })

  it('session C (file, SPEC-actions F4) takes the profile and the pre-session due.json (Checkpoint F O2)', () => {
    expect(parseScheduledArgs(['session', '--profile', 'afternoon', '--session', 'C', '--due', '/t/due.json'])).toEqual({ ok: true, verb: 'session', args: { profile: 'afternoon', session: 'C', due: '/t/due.json' } })
    expect(parseScheduledArgs(['log', '--profile', 'a', '--session', 'C', '--started-at', 's', '--ended-at', 'e', '--exit-code', '0', '--open-run-id', 'a:2026-11-13'])).toMatchObject({ ok: true, args: { session: 'C', openRunId: 'a:2026-11-13' } })
  })

  it('session D (fix, SPEC-actions F5) takes the profile and the one case it fixes', () => {
    expect(parseScheduledArgs(['session', '--profile', 'afternoon', '--session', 'D', '--case', 'afternoon:2026-11-19:wdio-jenkins:J:TC1'])).toEqual({ ok: true, verb: 'session', args: { profile: 'afternoon', session: 'D', case: 'afternoon:2026-11-19:wdio-jenkins:J:TC1' } })
    expect(parseScheduledArgs(['log', '--profile', 'a', '--session', 'D', '--started-at', 's', '--ended-at', 'e', '--exit-code', '0', '--open-run-id', 'a:2026-11-13'])).toMatchObject({ ok: true, args: { session: 'D', openRunId: 'a:2026-11-13' } })
  })

  it('the scheduler-run halves of C and D (SPEC-actions "Clarified in F5")', () => {
    const c = 'afternoon:2026-11-19:wdio-jenkins:J:TC1'
    expect(parseScheduledArgs(['prepare-fix', '--profile', 'afternoon', '--case', c])).toEqual({ ok: true, verb: 'prepare-fix', args: { profile: 'afternoon', case: c } })
    expect(parseScheduledArgs(['finish-fix', '--profile', 'a', '--case', c, '--started-at', 's', '--session-exit', 'timeout'])).toMatchObject({ ok: true, args: { sessionExit: 'timeout' } })
    expect(parseScheduledArgs(['finish-file', '--profile', 'a', '--due', '/t/due.json', '--started-at', 's', '--session-exit', '0'])).toMatchObject({ ok: true, args: { due: '/t/due.json' } })
    expect(parseScheduledArgs(['settle-fix', '--profile', 'a', '--case', c, '--started-at', 's', '--reason', 'fix chain timed out'])).toMatchObject({ ok: true })
    expect(parseScheduledArgs(['finish-fix', '--profile', 'a', '--case', c, '--started-at', 's', '--session-exit', 'x']).errors).toEqual(['--session-exit must be an exit code or timeout'])
    expect(parseScheduledArgs(['finish-file', '--profile', 'a']).errors).toEqual(['--due is required', '--started-at is required', '--session-exit is required'])
  })

  it('log: exit code as a number or null, --skip as a switch', () => {
    const base = ['log', '--profile', 'a', '--session', 'none', '--started-at', 's', '--ended-at', 'e']
    expect(parseScheduledArgs([...base, '--exit-code', '0', '--skip', '--reason', 'not-due']).args).toEqual({ profile: 'a', session: 'none', startedAt: 's', endedAt: 'e', exitCode: 0, skip: true, reason: 'not-due', trigger: 'terminal' })
    expect(parseScheduledArgs([...base, '--exit-code', 'null']).args).toMatchObject({ exitCode: null, skip: false })
  })

  it('log: --trigger names what started scheduled.sh (grok-bot | terminal, default terminal)', () => {
    const base = ['log', '--profile', 'a', '--session', 'none', '--started-at', 's', '--ended-at', 'e', '--exit-code', '0']
    expect(parseScheduledArgs([...base, '--trigger', 'grok-bot']).args).toMatchObject({ trigger: 'grok-bot' })
    expect(parseScheduledArgs(base).args).toMatchObject({ trigger: 'terminal' })
  })

  it('field takes dot paths', () => {
    expect(parseScheduledArgs(['field', 'a.b', 'c'])).toEqual({ ok: true, verb: 'field', args: { paths: ['a.b', 'c'] } })
  })

  it.each([
    [[], 'unknown verb'],
    [['field'], 'at least one dot path'],
    [['session', '--profile', 'a', '--session', 'A'], '--open-run is required'],
    [['session', '--profile', 'a', '--session', 'B'], '--run-dir is required'],
    [['session', '--profile', 'a', '--session', 'A', '--open-run'], '--open-run needs a value'],
    [['log', '--profile', 'a', '--session', 'A', '--started-at', 's', '--ended-at', 'e', '--exit-code', '1.5'], '--exit-code must be an integer or null'],
    [['log', '--profile', 'a', '--session', 'Z', '--started-at', 's', '--ended-at', 'e', '--exit-code', '1'], '--session must be A, B, C, D or none'],
    [['session', '--profile', 'a', '--session', 'E'], '--session must be A, B, C or D'],
    [['session', '--profile', 'a', '--session', 'D'], '--case is required'],
    [['session', '--profile', 'a', '--session', 'C'], '--due is required'],
    [['session', '--profile', 'a', '--session', 'D', '--case', 'x', '--due', '/d'], '--due does not apply to session D'],
    [['session', '--profile', 'a', '--session', 'C', '--case', 'x'], '--case does not apply to session C'],
    [['session', '--profile', 'a', '--session', 'C', '--run-dir', '/r'], '--run-dir does not apply to session C'],
    [['log', '--nope'], 'unknown argument --nope'],
    [['log', '--profile', 'a', '--session', 'A', '--started-at', 's', '--ended-at', 'e', '--exit-code', '1', '--trigger', 'cron'], '--trigger must be grok-bot or terminal'],
  ])('%j → %s', (argv, message) => {
    const out = parseScheduledArgs(argv)
    expect(out.ok).toBe(false)
    expect(out.errors.join('; ')).toContain(message)
  })
})
