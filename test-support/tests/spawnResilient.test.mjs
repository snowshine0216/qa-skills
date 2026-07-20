import { describe, it, expect } from 'vitest'
import { spawnResilient, spawnFailureCause, describeSpawn, MAX_ATTEMPTS } from '../spawnResilient.mjs'

describe('spawnFailureCause — distinguishes the two null-status events (#374)', () => {
  it('returns null when the child actually exited, even non-zero', () => {
    expect(spawnFailureCause({ status: 0 })).toBeNull()
    expect(spawnFailureCause({ status: 1 })).toBeNull()
  })

  it('names our own timeout', () => {
    expect(spawnFailureCause({ status: null, error: { code: 'ETIMEDOUT' } })).toBe('our-timeout')
  })

  it('names an external signal kill', () => {
    expect(spawnFailureCause({ status: null, signal: 'SIGKILL' })).toBe('external-signal:SIGKILL')
  })

  it('falls back rather than guessing', () => {
    expect(spawnFailureCause({ status: null })).toBe('unknown-no-status')
  })

  it('prefers our-timeout when both a signal and ETIMEDOUT are present', () => {
    // spawnSync SIGTERMs the child on timeout, so both fields are set; the
    // actionable cause is our budget, not the signal it used to enforce it.
    expect(spawnFailureCause({ status: null, signal: 'SIGTERM', error: { code: 'ETIMEDOUT' } })).toBe('our-timeout')
  })
})

describe('describeSpawn', () => {
  it('reports the cause instead of a bare null', () => {
    const line = describeSpawn({ status: null, signal: 'SIGKILL', stderr: 'boom' })
    expect(line).toContain('cause=external-signal:SIGKILL')
    expect(line).toContain('stderr=boom')
  })

  it('says completed for a real exit', () => {
    expect(describeSpawn({ status: 0, stderr: '' })).toContain('cause=completed')
  })
})

describe('spawnResilient — real subprocesses', () => {
  it('returns a successful run on the first attempt', () => {
    const r = spawnResilient('bash', ['-c', 'exit 0'], { encoding: 'utf8' })
    expect(r.status).toBe(0)
    expect(r.attempts).toBe(1)
  })

  it('does NOT retry a genuine non-zero exit — that would mask real failures', () => {
    const r = spawnResilient('bash', ['-c', 'exit 3'], { encoding: 'utf8' })
    expect(r.status).toBe(3)
    expect(r.attempts).toBe(1)
  })

  it('retries a timed-out spawn up to the cap, then reports the cause', () => {
    // `sleep 5` always outlives a 300ms budget, so every attempt times out and
    // the helper exhausts its retries — proving the retry path really runs.
    const r = spawnResilient('bash', ['-c', 'sleep 5'], { encoding: 'utf8', timeout: 300 })
    expect(r.status).toBeNull()
    expect(r.attempts).toBe(MAX_ATTEMPTS)
    expect(spawnFailureCause(r)).toBe('our-timeout')
  })
})
