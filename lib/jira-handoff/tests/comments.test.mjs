import { describe, expect, it } from 'vitest'
import { adfToText } from '../../jira/adf.mjs'
import { planApprovedComment, planFrozenComment, runStartedComment } from '../comments.mjs'

const owner = { id: '5c66-abc', name: 'Ana QA' }
const mentions = (doc) => doc.content.flatMap((p) => p.content).filter((n) => n.type === 'mention')

describe('planFrozenComment', () => {
  const doc = planFrozenComment({ key: 'BCIN-1', owner, file: 'BCIN-1-qa-plan-frozen-x.zip', cases: 12 })
  it('is an ADF doc that mentions the QA owner once', () => {
    expect(doc).toMatchObject({ version: 1, type: 'doc' })
    expect(mentions(doc)).toEqual([{ type: 'mention', attrs: { id: '5c66-abc', text: '@Ana QA' } }])
  })
  it('names the package, the case count and how to approve', () => {
    const text = adfToText(doc)
    expect(text).toContain('BCIN-1-qa-plan-frozen-x.zip')
    expect(text).toContain('12 cases')
    expect(text).toContain('Status: skeleton-approved')
  })
  it('without an owner it has no mention and says the QA Owner field is empty', () => {
    const bare = planFrozenComment({ key: 'BCIN-1', owner: null, file: 'f.zip', cases: 1 })
    expect(mentions(bare)).toEqual([])
    expect(adfToText(bare)).toContain('QA Owner is not set')
  })
})

describe('planApprovedComment', () => {
  it('names the approved package and mentions no one', () => {
    const doc = planApprovedComment({ key: 'BCIN-1', file: 'BCIN-1-qa-plan-approved-x.zip', cases: 3 })
    expect(mentions(doc)).toEqual([])
    expect(adfToText(doc)).toContain('approved')
    expect(adfToText(doc)).toContain('BCIN-1-qa-plan-approved-x.zip')
  })
})

describe('runStartedComment', () => {
  it('mentions the owner about the move to Validation In Progress and names the run', () => {
    const doc = runStartedComment({ key: 'BCIN-1', owner, runId: '20261126-1100', status: 'Validation In Progress', from: 'Ready For Validation' })
    expect(mentions(doc)).toHaveLength(1)
    const text = adfToText(doc)
    expect(text).toContain('Ready For Validation → Validation In Progress')
    expect(text).toContain('20261126-1100')
  })
})
