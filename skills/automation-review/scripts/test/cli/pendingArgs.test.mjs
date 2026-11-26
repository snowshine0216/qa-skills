// `pending --run <run folder>` argv parsing (#1268).
import { describe, it, expect } from 'vitest'
import { PENDING_USAGE, parsePendingArgs } from '../../lib/cli/pendingArgs.mjs'

describe('parsePendingArgs', () => {
  it('takes --run <run folder>', () => {
    expect(parsePendingArgs(['--run', '/d/run'])).toEqual({ ok: true, args: { run: '/d/run' } })
  })

  it('needs --run with a value', () => {
    expect(parsePendingArgs([])).toEqual({ ok: false, errors: ['--run is required'] })
    expect(parsePendingArgs(['--run'])).toEqual({ ok: false, errors: ['--run needs a value'] })
  })

  it('refuses any other argument, --finalize included (pending is read-only)', () => {
    expect(parsePendingArgs(['--run', '/d/run', '--bogus'])).toEqual({ ok: false, errors: ['unknown argument --bogus'] })
    expect(parsePendingArgs(['--run', '/d/run', '--finalize'])).toEqual({ ok: false, errors: ['unknown argument --finalize'] })
  })

  it('names the verb in its usage', () => {
    expect(PENDING_USAGE).toBe('run.sh pending --run <run folder>')
  })
})
