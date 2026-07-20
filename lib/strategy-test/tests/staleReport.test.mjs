import { describe, it, expect } from 'vitest'
import { buildWarning, redactCorrections, STALE_REVIEW_FILE } from '../staleReport.mjs'

describe('buildWarning — invalid stale corrections', () => {
  it('warns when 0 of N candidates promoted', () => {
    const warning = buildWarning({ candidateCount: 3, promotedCount: 0, invalidStaleCount: 0 })
    expect(warning).toContain('0 of 3')
  })

  it('returns undefined when nothing is wrong', () => {
    expect(buildWarning({ candidateCount: 2, promotedCount: 2, invalidStaleCount: 0 })).toBeUndefined()
  })

  it('names the review file so an auditor can find the corrections', () => {
    const warning = buildWarning({
      candidateCount: 1, promotedCount: 1, invalidStaleCount: 1, invalidStaleReasons: ['missing_target'],
    })
    expect(warning).toContain(STALE_REVIEW_FILE)
  })

  // A missing/self/forward target suppresses ONLY the correction record itself
  // (staleCorrections: `suppress = [index]`), so no earlier claim was taken out of play.
  it('says no earlier finding was suppressed when no correction was ambiguous', () => {
    const warning = buildWarning({
      candidateCount: 2,
      promotedCount: 2,
      invalidStaleCount: 2,
      invalidStaleReasons: ['missing_target', 'forward_reference'],
    })
    expect(warning).toMatch(/no earlier finding was suppressed/i)
  })

  // THE BUG: duplicate_target suppresses the correction AND every claimant of the named id
  // (staleCorrections: `suppress = [index, ...targetPositions]`). Telling an auditor that
  // such a correction "suppressed nothing" is factually false — durable findings WERE dropped.
  it('does NOT claim nothing was suppressed when a correction had a duplicate target', () => {
    const warning = buildWarning({
      candidateCount: 2,
      promotedCount: 0,
      invalidStaleCount: 1,
      invalidStaleReasons: ['duplicate_target'],
    })
    expect(warning).not.toMatch(/suppressed nothing/i)
    expect(warning).not.toMatch(/no earlier finding was suppressed/i)
    // and it must say what actually happened
    expect(warning).toMatch(/ambiguous/i)
    expect(warning).toMatch(/suppressed/i)
  })

  // Mixed batch: one ambiguous correction is enough to make the "nothing suppressed"
  // claim false for the batch as a whole.
  it('reports the ambiguous outcome when reasons are mixed', () => {
    const warning = buildWarning({
      candidateCount: 3,
      promotedCount: 1,
      invalidStaleCount: 2,
      invalidStaleReasons: ['missing_target', 'duplicate_target'],
    })
    expect(warning).not.toMatch(/no earlier finding was suppressed/i)
    expect(warning).toMatch(/ambiguous/i)
  })
})

// C1/I6: the review artifact is PERSISTED to disk (stale_findings_review.json), so it is
// a disclosure surface in its own right. `containsSecret` only knows five header/token
// shapes; the repo's established persisted-evidence helper is `redactEvidence`, which
// also strips URL-borne credentials and internal hostnames/IPs. redactCorrections must
// run redactEvidence FIRST, then apply the containsSecret placeholder to whatever survives.
describe('redactCorrections — persisted review text', () => {
  const record = (over) => ({
    finding_id: 'u:1:1',
    captured_at: '2026-07-20T00:00:00Z',
    finding: 'benign summary',
    evidence: 'benign evidence',
    ...over,
  })

  // I6 mutation guard: the pre-existing coverage planted its secret in `evidence` only,
  // so narrowing REVIEW_TEXT_FIELDS to ['evidence'] left the whole suite green. This
  // case plants it in `finding`, which is equally executor-authored free text.
  it('redacts a secret planted in the `finding` field, not just `evidence`', () => {
    const [out] = redactCorrections([record({ finding: 'login worked with Bearer abc.def.ghi' })])
    expect(out.finding).not.toMatch(/abc\.def\.ghi/)
    expect(out.finding).toMatch(/redacted/i)
    expect(out.evidence).toBe('benign evidence')
  })

  it('redacts a URL-borne authToken that containsSecret does not recognise', () => {
    const [out] = redactCorrections([
      record({ evidence: 'opened https://host/app?authToken=SUPERSECRET123 and it rendered' }),
    ])
    expect(out.evidence).not.toMatch(/SUPERSECRET123/)
    expect(out.evidence).toContain('authToken=[REDACTED]')
  })

  it('redacts a password= credential in either text field', () => {
    const [out] = redactCorrections([
      record({ finding: 'signed in with password=hunter2', evidence: 'user=x&pwd=hunter2' }),
    ])
    expect(out.finding).not.toMatch(/hunter2/)
    expect(out.evidence).not.toMatch(/hunter2/)
  })

  it('redacts internal lab IPs/hostnames the durable gate never looked at', () => {
    const [out] = redactCorrections([record({ evidence: 'reproduced at 10.23.39.175' })])
    expect(out.evidence).not.toMatch(/10\.23\.39\.175/)
    expect(out.evidence).toContain('[REDACTED_IP]')
  })

  it('leaves clean records untouched (same object identity, no gratuitous copies)', () => {
    const clean = record({})
    const [out] = redactCorrections([clean])
    expect(out).toBe(clean)
  })

  it('does not mutate the input records', () => {
    const input = record({ finding: 'saw ?authToken=LEAKME here' })
    redactCorrections([input])
    expect(input.finding).toBe('saw ?authToken=LEAKME here')
  })
})
