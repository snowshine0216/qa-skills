import { expect, test } from 'vitest'
import { appendRecord } from '../../../../../../lib/q4-workflow/evidence/records.mjs'
import { sha256 } from '../../../lib/dashboard/source.mjs'
import { acceptedAnswers } from '../../../lib/attribution/metrics/reader.mjs'
test('rejected native history transports validated answer clock, record lineage and document binding without admission', () => {
  const { document } = appendRecord(null, { id: 'qp-wrong-owner', kind: 'qa-progress-ai-label-confirmation', expectedRevision: null,
    sourceKey: 'source', actor: 'QA Progress Reporter', recordedAt: '2026-10-28T05:00:00Z', payload: {
      schema: 'qa-progress/v1', type: 'ai-label-confirmation', issueKey: 'BCIN-1', labels: ['discovered'],
      factsDigest: 'facts', reviewer: 'stranger', sourceRef: 'untrusted-source',
    } })
  const bytes = JSON.stringify(document), input = { id: document.id, bytes, sha256: sha256(bytes) }
  const result = acceptedAnswers([input], 'owner')
  expect(result.confirmations).toEqual([])
  expect(result.gaps).toEqual([expect.objectContaining({ code: 'ATTRIBUTION_ANSWER_UNPROVEN', key: document.id,
    recordedAt: document.history[0].recordedAt, revisionId: document.history[0].revisionId, predecessor: null,
    document: { id: document.id, sha256: input.sha256 }, answer: document.history[0] })])
  expect(input.bytes).toBe(bytes)
})
