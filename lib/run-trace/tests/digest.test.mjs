// Content digests + the provenance fingerprint — PURE.
//
// The fingerprint answers exactly one question: "were these two runs produced by
// the same generator?". It is NOT an identity (that is the run id) and NOT a
// quality signal. Plan blind spot 4: no existing run records VERSION, git SHA or
// flags, and git cannot reconstruct them because VERSION bumps several times a
// day and non-monotonically. So the fingerprint has to be honest about unknown
// inputs rather than silently treating "unknown" as "same".
import { describe, it, expect } from 'vitest'
import { digestText, digestJson, provenanceFingerprint, UNKNOWN_FINGERPRINT } from '../digest.mjs'

describe('digestText', () => {
  it('is plain SHA-256 over the UTF-8 bytes', () => {
    expect(digestText('')).toBe('e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855')
    expect(digestText('hello')).toBe('2cf24dba5fb0a30e26e83b2ac5b9e29e1b161e5c1fa7425e73043362938b9824')
  })

  it('treats a null-ish input as the empty string rather than as the literal "null"', () => {
    expect(digestText(null)).toBe(digestText(''))
    expect(digestText(undefined)).toBe(digestText(''))
  })
})

describe('digestJson', () => {
  it('is independent of key order — a record is its content, not its serialization', () => {
    expect(digestJson({ a: 1, b: 2 })).toBe(digestJson({ b: 2, a: 1 }))
    expect(digestJson({ x: { p: 1, q: 2 } })).toBe(digestJson({ x: { q: 2, p: 1 } }))
  })

  it('is NOT independent of array order — order is semantic in a scenario list', () => {
    expect(digestJson({ a: [1, 2] })).not.toBe(digestJson({ a: [2, 1] }))
  })

  it('matches the canonical-json bytes the rest of the repo hashes', () => {
    expect(digestJson({ a: 1, b: 2 }))
      .toBe('e8d38819d39f705646bfb643368eca78f7db476c16471dbc33b941b27326410d')
  })
})

describe('provenanceFingerprint', () => {
  const run = { version: '0.15.53.0', gitSha: 'cdb4d778', flags: ['--resume'] }

  it('is stable across calls for the same generator', () => {
    expect(provenanceFingerprint(run)).toBe(provenanceFingerprint({ ...run }))
  })

  it('ignores flag ORDER but not flag SET — two flags are two flags either way', () => {
    const two = { ...run, flags: ['--refine', '--resume'] }
    expect(provenanceFingerprint(two)).toBe(provenanceFingerprint({ ...run, flags: ['--resume', '--refine'] }))
    expect(provenanceFingerprint(two)).not.toBe(provenanceFingerprint(run))
  })

  it('deduplicates a repeated flag — `--resume --resume` is one flag', () => {
    expect(provenanceFingerprint({ ...run, flags: ['--resume', '--resume'] })).toBe(provenanceFingerprint(run))
  })

  it('changes when the version changes on the FULL dotted tuple, not the major', () => {
    // VERSION is 0.15.53.0 — major is always 0, so a major-component comparison
    // would call every run in the repo's history identical.
    expect(provenanceFingerprint({ ...run, version: '0.15.53.1' })).not.toBe(provenanceFingerprint(run))
    expect(provenanceFingerprint({ ...run, version: '0.15.52.1' })).not.toBe(provenanceFingerprint(run))
  })

  it('changes when the git sha changes at the same version', () => {
    // The two are not redundant: VERSION moves backwards as parallel worktree
    // branches merge out of order, so one version string spans several trees.
    expect(provenanceFingerprint({ ...run, gitSha: 'deadbeef' })).not.toBe(provenanceFingerprint(run))
  })

  it('reports an unknown fingerprint when version or sha is missing, never a real-looking one', () => {
    expect(provenanceFingerprint({ version: '', gitSha: 'cdb4d778', flags: [] })).toBe(UNKNOWN_FINGERPRINT)
    expect(provenanceFingerprint({ version: '0.15.53.0', gitSha: null, flags: [] })).toBe(UNKNOWN_FINGERPRINT)
    expect(provenanceFingerprint({})).toBe(UNKNOWN_FINGERPRINT)
    expect(provenanceFingerprint()).toBe(UNKNOWN_FINGERPRINT)
  })

  it('does not let two unknown-provenance runs masquerade as a real cohort', () => {
    // Every pre-S0 run lands here. They are all equal to each other, which is
    // true, and distinguishable from any stamped run, which is the point.
    expect(UNKNOWN_FINGERPRINT).toBe('unknown')
    expect(provenanceFingerprint(run)).not.toBe(UNKNOWN_FINGERPRINT)
  })

  it('returns a short hex fingerprint, not a full digest — it is a label, not a proof', () => {
    expect(provenanceFingerprint(run)).toMatch(/^[0-9a-f]{12}$/)
  })

  it('never mutates its input', () => {
    const input = { ...run, flags: ['--resume', '--refine'] }
    const snapshot = JSON.parse(JSON.stringify(input))
    provenanceFingerprint(input)
    expect(input).toEqual(snapshot)
  })
})
