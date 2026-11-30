import { describe, expect, it } from 'vitest'
import { createdOnOrAfter, prFacts, validatePrRecord } from '../../../lib/readers/github/prs.mjs'

// A record shaped like `gh pr list --json number,title,state,...` (sanitized).
const raw = (overrides = {}) => ({
  number: 25436, state: 'MERGED', title: 'QAC-569; TC85322 Sort settle + BCIN-152_07 Custom Sort in-use 8',
  createdAt: '2026-10-30T08:00:00Z', updatedAt: '2026-10-31T08:00:00Z', mergedAt: '2026-10-31T07:00:00Z', closedAt: '2026-10-31T07:00:00Z',
  headRefName: 'fix/QAC-569-sort-tc85322-show-totals-reader', body: 'Fixes TC99187_04 / _05. Found while checking BCIN-10706.',
  statusCheckRollup: [{ __typename: 'StatusContext', context: 'ci', state: 'SUCCESS' }], ...overrides,
})

describe('validatePrRecord', () => {
  it('accepts a well-formed record, including a null body and null dates', () => {
    expect(validatePrRecord(raw())).toEqual({ ok: true })
    expect(validatePrRecord(raw({ body: null, mergedAt: null, closedAt: null, state: 'OPEN', statusCheckRollup: null }))).toEqual({ ok: true })
  })

  it.each([
    ['not an object', null, 'NOT_AN_OBJECT'],
    ['a missing number', raw({ number: undefined }), 'BAD_NUMBER'],
    ['a string number', raw({ number: '25436' }), 'BAD_NUMBER'],
    ['an unknown state', raw({ state: 'DRAFT' }), 'BAD_STATE'],
    ['a bad createdAt', raw({ createdAt: 'yesterday' }), 'BAD_DATE:createdAt'],
    ['a bad mergedAt', raw({ mergedAt: 12 }), 'BAD_DATE:mergedAt'],
    ['a missing title', raw({ title: undefined }), 'BAD_TEXT:title'],
    ['a non-text body', raw({ body: {} }), 'BAD_TEXT:body'],
    ['checks that are not a list', raw({ statusCheckRollup: 'green' }), 'BAD_CHECKS'],
  ])('rejects %s', (_name, record, reason) => {
    expect(validatePrRecord(record)).toEqual({ ok: false, reason })
  })
})

describe('prFacts', () => {
  it('collects Jira keys (QAC- included) and TC ids from title, body and branch', () => {
    const facts = prFacts(raw(), 'mstr-kiai/web-dossier')
    expect(facts).toMatchObject({
      repo: 'mstr-kiai/web-dossier', number: 25436, state: 'MERGED', createdAt: '2026-10-30T08:00:00Z',
      mergedAt: '2026-10-31T07:00:00Z', closedAt: '2026-10-31T07:00:00Z', headRefName: 'fix/QAC-569-sort-tc85322-show-totals-reader',
      firstCiGreen: true, aiQa: { status: 'absent', reason: null, tcs: [], approvedChanges: [] },
    })
    expect(facts.keys).toEqual(['BCIN-10706', 'QAC-569'])
    expect(facts.tcs).toEqual(['TC85322', 'BCIN-152_07', 'TC99187_04', 'TC99187_05'])
  })

  it('adds the ai-qa/v1 fixed TCs to the TC list', () => {
    const body = '```ai-qa\n{"schema":"ai-qa/v1","kind":"ai-fix","tcsFixed":["TC00001_01"],"tcsNotFixed":[]}\n```'
    const facts = prFacts(raw({ title: 'QAC-569; settle', headRefName: 'fix/x', body }), 'mstr-kiai/web-dossier')
    expect(facts.aiQa.status).toBe('valid')
    expect(facts.tcs).toEqual(['TC00001_01'])
    expect(facts.keys).toEqual(['QAC-569'])
  })

  it('carries the approved plan digest of a valid ai-qa block, [] otherwise', () => {
    const D = `sha256:${'c'.repeat(64)}`
    const block = { schema: 'ai-qa/v1', kind: 'ai-fix', tcsFixed: ['TC00001_01'], tcsNotFixed: [], approval: { approved: true, authorizationDigest: D } }
    const body = '```ai-qa\n' + JSON.stringify(block) + '\n```'
    expect(prFacts(raw({ body }), 'mstr-kiai/web-dossier').planDigests).toEqual([D])
    expect(prFacts(raw(), 'mstr-kiai/web-dossier').planDigests).toEqual([])
  })

  it('never carries the body or the raw checks', () => {
    const facts = prFacts(raw(), 'mstr-kiai/web-dossier')
    expect(facts).not.toHaveProperty('body')
    expect(facts).not.toHaveProperty('statusCheckRollup')
  })
})

describe('createdOnOrAfter', () => {
  it('keeps PRs created on or after the cutoff day', () => {
    expect(createdOnOrAfter('2026-10-01')(raw({ createdAt: '2026-10-01T00:00:01Z' }))).toBe(true)
    expect(createdOnOrAfter('2026-10-01')(raw({ createdAt: '2026-09-30T23:59:59Z' }))).toBe(false)
  })
})
