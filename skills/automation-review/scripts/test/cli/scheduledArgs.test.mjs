// argv parsing of the scheduled.sh helper (T24). Pure.
import { describe, expect, it } from 'vitest'
import { parseScheduledArgs } from '../../lib/cli/scheduledArgs.mjs'

describe('parseScheduledArgs', () => {
  it('session A / B', () => {
    expect(parseScheduledArgs(['session', '--profile', 'afternoon', '--session', 'A', '--open-run', 'none'])).toEqual({ ok: true, verb: 'session', args: { profile: 'afternoon', session: 'A', openRun: 'none' } })
    expect(parseScheduledArgs(['session', '--profile', 'afternoon', '--session', 'B', '--run-dir', '/r'])).toMatchObject({ ok: true, args: { session: 'B', runDir: '/r' } })
  })

  it('log: exit code as a number or null, --skip as a switch', () => {
    const base = ['log', '--profile', 'a', '--session', 'none', '--started-at', 's', '--ended-at', 'e']
    expect(parseScheduledArgs([...base, '--exit-code', '0', '--skip', '--reason', 'not-due']).args).toEqual({ profile: 'a', session: 'none', startedAt: 's', endedAt: 'e', exitCode: 0, skip: true, reason: 'not-due' })
    expect(parseScheduledArgs([...base, '--exit-code', 'null']).args).toMatchObject({ exitCode: null, skip: false })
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
    [['log', '--profile', 'a', '--session', 'Z', '--started-at', 's', '--ended-at', 'e', '--exit-code', '1'], '--session must be A, B or none'],
    [['log', '--nope'], 'unknown argument --nope'],
  ])('%j → %s', (argv, message) => {
    const out = parseScheduledArgs(argv)
    expect(out.ok).toBe(false)
    expect(out.errors.join('; ')).toContain(message)
  })
})
