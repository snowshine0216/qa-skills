// One automatic re-dispatch (SPEC-hand-check F1), pure: which results are dispatched once more, the
// retry manifest, and the mark a second result carries.
import { describe, expect, it } from 'vitest'
import { HAND_RETRY_MANIFEST_FILE, retryManifest, retryableResults, withRetry } from '../../lib/hand/retry.mjs'

const r = (slug, over = {}) => ({ caseId: `c:${slug}`, slug, status: 'checked', verdict: 'PASS', notes: '', ...over })

describe('retryableResults', () => {
  it('no output and invalid output are dispatched once more', () => {
    const results = [r('a', { status: 'no-output', verdict: 'INCONCLUSIVE (no output)' }), r('b', { status: 'invalid-output', verdict: 'INCONCLUSIVE (invalid output: missing evidence)' }), r('c')]
    expect(retryableResults(results).map((x) => x.slug)).toEqual(['a', 'b'])
  })

  it('a browser crash noted on an inconclusive result is retried; environment reasons are not', () => {
    const results = [
      r('a', { verdict: 'INCONCLUSIVE (unresolved openUrl)', notes: 'The browser crashed at step 2.' }),
      r('b', { verdict: 'INCONCLUSIVE (host unreachable)', notes: 'browser crash after the probe' }),
      r('c', { verdict: 'INCONCLUSIVE (setup failed: login 401)', notes: '' }),
      r('d', { verdict: 'INCONCLUSIVE (login rejected)', notes: '' }),
      r('e', { verdict: 'PASS', notes: 'a browser crash in attempt 2, rerun fine' }),
      r('f', { status: 'scope-violation', verdict: 'INCONCLUSIVE (scope violation)', notes: 'browser crashed' }),
    ]
    expect(retryableResults(results).map((x) => x.slug)).toEqual(['a'])
  })
})

describe('retryManifest', () => {
  const manifest = {
    kind: 'HandManifest', stage: 'hand', runId: 'x:2026-11-19', sequential: true, resume: 'R',
    requests: [
      { caseId: 'c:a', slug: 'a', dispatch: { agentName: 'automation-review-hand', args: { label: 'hand:a', task: 'Hand-check one case.', output_file: '/run/hand/a.json' } } },
      { caseId: 'c:b', slug: 'b', dispatch: { agentName: 'automation-review-hand', args: { label: 'hand:b', task: 'Other.', output_file: '/run/hand/b.json' } } },
    ],
  }

  it('keeps only the retried checks, marks each retryOf its first dispatch and says why in the task', () => {
    const m = retryManifest({ manifest, retry: [r('a', { status: 'invalid-output', verdict: 'INCONCLUSIVE (invalid output: missing evidence)' })] })
    expect(HAND_RETRY_MANIFEST_FILE).toBe('hand/manifest-retry.json')
    expect(m).toMatchObject({ kind: 'HandManifest', stage: 'hand-retry', sequential: true, resume: 'R' })
    expect(m.requests).toHaveLength(1)
    expect(m.requests[0]).toMatchObject({ caseId: 'c:a', retryOf: 'hand:a' })
    expect(m.requests[0].dispatch.args.label).toBe('hand:a:retry')
    expect(m.requests[0].dispatch.args.task.split('\n')[0]).toBe('Second dispatch of this check (the first ended INCONCLUSIVE (invalid output: missing evidence)): start over in a fresh browser session; the first dispatch\'s files were moved to dispatch-1/.')
    expect(m.requests[0].dispatch.args.task).toContain('Hand-check one case.')
    expect(m.requests[0].dispatch.args.output_file).toBe('/run/hand/a.json')
  })
})

describe('withRetry', () => {
  it('marks the second result with its first dispatch and first verdict', () => {
    expect(withRetry(r('a'), { slug: 'a', verdict: 'INCONCLUSIVE (no output)' })).toMatchObject({ retryOf: 'hand:a', firstVerdict: 'INCONCLUSIVE (no output)', verdict: 'PASS' })
  })
})
