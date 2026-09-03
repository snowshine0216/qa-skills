import { describe, expect, it } from 'vitest'
import { reopenClarificationQuestions } from '../../lib/clarification/reask.mjs'

const Q1 = 'clq_clock_expected'
const Q2 = 'clq_clock_applicability'

function closedDecision(questionId) {
  return {
    question_id: questionId,
    status: 'accepted',
    selected_choice_id: 'ch_appear',
    decision_basis: 'inline-ingest: selected ch_appear',
    responder: 'ada@example.com',
    role: 'QA',
    answered_at: '2026-09-02T15:00:00Z',
    other_payload: null,
    reject_reason_kind: null,
  }
}

describe('reopenClarificationQuestions', () => {
  it('returns a new unchanged object when ids are missing or empty', () => {
    const decisions = { [Q1]: closedDecision(Q1) }
    const missing = reopenClarificationQuestions(decisions, null)
    const empty = reopenClarificationQuestions(decisions, [])
    expect(missing).not.toBe(decisions)
    expect(empty).not.toBe(decisions)
    expect(missing).toEqual(decisions)
    expect(empty).toEqual(decisions)
  })

  it('does not mutate the input decisions object', () => {
    const decisions = { [Q1]: closedDecision(Q1) }
    const before = JSON.stringify(decisions)
    reopenClarificationQuestions(decisions, [Q1])
    expect(JSON.stringify(decisions)).toBe(before)
  })

  it('reopens named ids as open while keeping the prior envelope for audit', () => {
    const decisions = { [Q1]: closedDecision(Q1), [Q2]: closedDecision(Q2) }
    const next = reopenClarificationQuestions(decisions, [Q1])
    expect(next[Q1].status).toBe('open')
    expect(next[Q1].selected_choice_id).toBeNull()
    expect(next[Q1].decision_basis).toBe('inline-ingest: selected ch_appear')
    expect(next[Q1].responder).toBe('ada@example.com')
    expect(next[Q1].role).toBe('QA')
    expect(next[Q1].answered_at).toBe('2026-09-02T15:00:00Z')
    expect(next[Q2].status).toBe('accepted')
    expect(next[Q2].selected_choice_id).toBe('ch_appear')
  })

  it('refuses an unknown id without using exit 9', () => {
    const decisions = { [Q1]: closedDecision(Q1) }
    expect(() => reopenClarificationQuestions(decisions, ['clq_unknown'])).toThrow(/clq_unknown/)
    try {
      reopenClarificationQuestions(decisions, ['clq_unknown'])
    } catch (error) {
      expect(error.code).not.toBe(9)
      expect(error.message).toContain('clq_unknown')
    }
  })
})
