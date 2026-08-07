import { afterEach, describe, expect, it, vi } from 'vitest'
import { api } from '../static/api.js'

const failedResponse = (status, body) => ({
  ok: false,
  status,
  json: vi.fn().mockResolvedValue(body),
})

const reviewActionRequests = Object.freeze([
  ['Promote', () => api.promoteArtifact('proposal:one', {
    action: 'promote', actor: 'local-operator', comment: 'Evidence checked.', expected_digest: 'sha256:one',
    expected_status: 'needs-review', expected_version: 3, request_id: 'request-promote',
  }), '/api/artifacts/proposal%3Aone/promotions', '{"action":"promote","actor":"local-operator","comment":"Evidence checked.","expected_digest":"sha256:one","expected_status":"needs-review","expected_version":3,"request_id":"request-promote"}'],
  ['Approve', () => api.reviewArtifact('proposal:one', {
    action: 'approve', actor: 'local-operator', comment: 'Evidence checked.', expected_digest: 'sha256:one',
    expected_status: 'needs-review', expected_version: 3, request_id: 'request-approve',
  }), '/api/artifacts/proposal%3Aone/reviews', '{"action":"approve","actor":"local-operator","comment":"Evidence checked.","expected_digest":"sha256:one","expected_status":"needs-review","expected_version":3,"request_id":"request-approve"}'],
  ['Request changes', () => api.reviewArtifact('proposal:one', {
    action: 'request-changes', actor: 'local-operator', comment: 'Evidence needs revision.', expected_digest: 'sha256:one',
    expected_status: 'needs-review', expected_version: 3, request_id: 'request-changes',
  }), '/api/artifacts/proposal%3Aone/reviews', '{"action":"request-changes","actor":"local-operator","comment":"Evidence needs revision.","expected_digest":"sha256:one","expected_status":"needs-review","expected_version":3,"request_id":"request-changes"}'],
  ['Reject', () => api.reviewArtifact('proposal:one', {
    action: 'reject', actor: 'local-operator', comment: 'Evidence is invalid.', expected_digest: 'sha256:one',
    expected_status: 'needs-review', expected_version: 3, request_id: 'request-reject',
  }), '/api/artifacts/proposal%3Aone/reviews', '{"action":"reject","actor":"local-operator","comment":"Evidence is invalid.","expected_digest":"sha256:one","expected_status":"needs-review","expected_version":3,"request_id":"request-reject"}'],
  ['Feedback', () => api.artifactFeedback({
    request_id: 'request-feedback', artifact_id: 'proposal:one', artifact_digest: 'sha256:one',
    reviewer: 'local-operator', note: 'Evidence checked.',
  }), '/api/feedback', '{"request_id":"request-feedback","artifact_id":"proposal:one","artifact_digest":"sha256:one","reviewer":"local-operator","note":"Evidence checked."}'],
])

afterEach(() => vi.unstubAllGlobals())

describe('dashboard API', () => {
  it.each(reviewActionRequests)('posts the exact %s Review Center contract', async (_label, submit, expectedPath, expectedBody) => {
    const fetch = vi.fn().mockResolvedValue({
      ok: true, status: 200, json: vi.fn().mockResolvedValue({}),
    })
    vi.stubGlobal('fetch', fetch)

    await submit()

    expect(fetch).toHaveBeenCalledOnce()
    expect(fetch).toHaveBeenCalledWith(expectedPath, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: expectedBody,
    })
  })

  it('requests Golden catalogs, details, and bounded exact components', async () => {
    const fetch = vi.fn().mockResolvedValue({
      ok: true, status: 200, json: vi.fn().mockResolvedValue({}),
    })
    vi.stubGlobal('fetch', fetch)

    await api.goldenPlans()
    await api.goldenPlan('BCVE/6124')
    await api.reference('ref:golden', 0, 512 * 1024)

    expect(fetch.mock.calls.map(([path]) => path)).toEqual([
      '/api/golden-plans',
      '/api/golden-plans/BCVE%2F6124',
      '/api/references/ref%3Agolden?offset=0&length=524288',
    ])
  })

  it('reads structured and legacy string error messages without object coercion', async () => {
    const fetch = vi.fn()
      .mockResolvedValueOnce(failedResponse(404, { error: { code: 'EVALUATION_CASE_NOT_FOUND', message: 'Unknown evaluation case', retryable: false, details: {} } }))
      .mockResolvedValueOnce(failedResponse(409, { error: 'Request ID conflict' }))
    vi.stubGlobal('fetch', fetch)

    await expect(api.evaluationCase('missing')).rejects.toMatchObject({ message: 'Unknown evaluation case', code: 'EVALUATION_CASE_NOT_FOUND' })
    await expect(api.evaluationCase('legacy')).rejects.toThrow('Request ID conflict')
  })

  it('uses the status fallback for absent or malformed error bodies', async () => {
    const malformed = failedResponse(503, null)
    malformed.json.mockRejectedValue(new SyntaxError('Unexpected end of JSON input'))
    vi.stubGlobal('fetch', vi.fn()
      .mockResolvedValueOnce(failedResponse(502, {}))
      .mockResolvedValueOnce(malformed))

    await expect(api.evaluationCase('absent')).rejects.toThrow('Request failed: 502')
    await expect(api.evaluationCase('malformed')).rejects.toThrow('Request failed: 503')
  })

  it('forwards an optional abort signal for replay status reads', async () => {
    const fetch = vi.fn().mockResolvedValue({
      ok: true, status: 200, json: vi.fn().mockResolvedValue({ run_id: 'eval-phase0-signal' }),
    })
    vi.stubGlobal('fetch', fetch)
    const controller = new AbortController()

    await expect(api.evaluationReplay('eval-phase0-signal', { signal: controller.signal }))
      .resolves.toMatchObject({ run_id: 'eval-phase0-signal' })

    expect(fetch).toHaveBeenCalledWith('/api/evaluation-replays/eval-phase0-signal', {
      signal: controller.signal,
    })
  })
})
