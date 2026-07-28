// Phase-0 provenance wiring (S0). The pure shaping is pinned in
// lib/run-trace/tests/provenance.test.mjs and the readers in
// stampProvenance.test.mjs; what is pinned HERE is the phase-0 call site's own
// two behaviours — where the flags come from, and that a --resume re-entry does
// not restamp.
//
// No mocks: this reads the real repository's VERSION and HEAD, because that is
// exactly what a real run stamps.
import { describe, it, expect, afterEach } from 'vitest'
import { applyRunProvenance } from '../../lib/phase0/runPhase0.mjs'

const previousFlags = process.env.FQPO_RUN_FLAGS

afterEach(() => {
  if (previousFlags === undefined) delete process.env.FQPO_RUN_FLAGS
  else process.env.FQPO_RUN_FLAGS = previousFlags
})

describe('applyRunProvenance', () => {
  it('stamps version_at_start, git_sha and flags onto the run', () => {
    process.env.FQPO_RUN_FLAGS = 'BCIN-8194 --dry-run --no-xf-audit'
    const run = { run_key: 'abc' }

    applyRunProvenance(run)

    expect(run.version_at_start).toMatch(/^\d+\.\d+/)
    expect(run.git_sha).toMatch(/^[0-9a-f]{40}$/)
    expect(run.flags).toEqual(['--dry-run', '--no-xf-audit'])
    expect(run.provenance_schema_version).toBe(1)
  })

  // The NAME is provenance; the VALUE is a leak risk. Dropping both — which is
  // what this used to assert — is how the 2026-07-27 pilot recorded `flags: []`
  // for a run invoked with --feature-type, erasing the one fact that most
  // changes how the run should be read.
  it('records a value-bearing flag by NAME while dropping the value that could carry a token', () => {
    process.env.FQPO_RUN_FLAGS = 'BCIN-8194 --confluence-url https://x/pages/1?token=secret --dry-run'
    const run = {}
    applyRunProvenance(run)
    expect(run.flags).toEqual(['--confluence-url', '--dry-run'])
    expect(JSON.stringify(run)).not.toContain('secret')
  })

  it('does NOT restamp on a --resume re-entry — the stamp names the run\'s real start', () => {
    process.env.FQPO_RUN_FLAGS = ''
    const run = { version_at_start: '0.15.49', git_sha: 'deadbeef', flags: ['--dry-run'] }

    applyRunProvenance(run)

    expect(run.version_at_start).toBe('0.15.49')
    expect(run.git_sha).toBe('deadbeef')
    expect(run.flags).toEqual(['--dry-run'])
  })

  it('restamps a run that recorded a NULL version — null is a recorded gap, undefined is unstamped', () => {
    process.env.FQPO_RUN_FLAGS = ''
    const run = { version_at_start: null }
    applyRunProvenance(run)
    expect(run.version_at_start).toBeNull()
  })

  it('records an empty flag list when the run carried no flags', () => {
    delete process.env.FQPO_RUN_FLAGS
    const run = {}
    applyRunProvenance(run)
    expect(run.flags).toEqual([])
  })
})
