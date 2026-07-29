import { describe, it, expect } from 'vitest'
import { spawnResilient, spawnFailureCause, describeSpawn, MAX_ATTEMPTS } from '../spawnResilient.mjs'

// Measured, not guessed: these children were timed across a full idle run and
// three concurrent full-suite runs. The slowest sample in the repo was 13.6s and
// none of 417 exceeded 15s, so 30000 leaves >2x headroom over the measured tail —
// only a genuinely wedged child trips it. Bounding is the point: an unbounded slow
// child surfaces as a vitest testTimeout naming the TEST, while a bound surfaces as
// ETIMEDOUT naming the SPAWN, and spawnResilient then gives the transient one a retry.
//
// Comments go ABOVE the declaration: numericConstants() anchors on `\s*$`, so a
// trailing `// why` makes the value unresolvable and the gate silently falls back
// to its 30000 default.
const SPAWN_TIMEOUT_MS = 30000
// 1 x MAX_ATTEMPTS x SPAWN_TIMEOUT_MS
const ONE_SPAWN_BUDGET_MS = 60000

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
  it('returns a successful run on the first attempt', { timeout: ONE_SPAWN_BUDGET_MS }, () => {
    const r = spawnResilient('bash', ['-c', 'exit 0'], { timeout: SPAWN_TIMEOUT_MS, encoding: 'utf8' })
    expect(r.status).toBe(0)
    expect(r.attempts).toBe(1)
  })

  it('does NOT retry a genuine non-zero exit — that would mask real failures', { timeout: ONE_SPAWN_BUDGET_MS }, () => {
    const r = spawnResilient('bash', ['-c', 'exit 3'], { timeout: SPAWN_TIMEOUT_MS, encoding: 'utf8' })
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
