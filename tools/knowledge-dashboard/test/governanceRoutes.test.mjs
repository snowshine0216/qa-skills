import { describe, expect, it, vi } from 'vitest'
import { governanceGetRoute } from '../lib/governanceRoutes.mjs'

const request = { method: 'GET' }
const contextFor = reader => ({ reviewCenter: async () => reader, roots: {} })

describe('Review Center governance routes', () => {
  it('forwards the complete Queue filter contract', async () => {
    const reader = { readQueue: vi.fn(() => []), readFeedback: vi.fn(() => []), readDecisions: vi.fn(() => []), summary: vi.fn(() => ({ counts: {}, attention_count: 0 })) }
    const filters = 'artifact_id=a&status=Draft&current=true&kind=live-article&source=Repository&actor=qa&text=evidence&from=2026-08-01&to=2026-08-08'

    await governanceGetRoute({ request, url: new URL(`http://local/api/review-center?${filters}`), parts: [], context: contextFor(reader) })

    expect(reader.readQueue).toHaveBeenCalledWith({ artifact_id: 'a', status: 'Draft', current: 'true', kind: 'live-article', source: 'Repository', actor: 'qa', text: 'evidence', from: '2026-08-01', to: '2026-08-08' })
  })

  it('forwards Feedback-only author/type/query filters and Decision-only actor/action filters', async () => {
    const reader = { readFeedback: vi.fn(() => []), readDecisions: vi.fn(() => []) }
    const context = contextFor(reader)

    await governanceGetRoute({ request, url: new URL('http://local/api/review-center/feedback?artifact_id=a&source=Sync&author=reviewer&feedback_type=retrieval&query=session&from=2026-08-01&to=2026-08-08'), parts: [], context })
    await governanceGetRoute({ request, url: new URL('http://local/api/review-center/decisions?artifact_id=a&source=Sync&actor=qa&action=reject&query=evidence&from=2026-08-01&to=2026-08-08'), parts: [], context })

    expect(reader.readFeedback).toHaveBeenCalledWith({ artifact_id: 'a', source: 'Sync', author: 'reviewer', feedback_type: 'retrieval', query: 'session', from: '2026-08-01', to: '2026-08-08' })
    expect(reader.readDecisions).toHaveBeenCalledWith({ artifact_id: 'a', source: 'Sync', actor: 'qa', action: 'reject', query: 'evidence', from: '2026-08-01', to: '2026-08-08' })
  })

  it('rejects filters that belong to a different Review Center view', async () => {
    const reader = { readQueue: vi.fn(() => []), readFeedback: vi.fn(() => []), readDecisions: vi.fn(() => []), summary: vi.fn(() => ({ counts: {}, attention_count: 0 })) }
    await expect(governanceGetRoute({
      request, url: new URL('http://local/api/review-center?author=reviewer'), parts: [], context: contextFor(reader),
    })).rejects.toThrow('unknown filters')
  })
})
