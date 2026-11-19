// "Which Jira defect is this?" cards for unlinked run issues (SPEC-data-accuracy §4.3).
import { describe, expect, it } from 'vitest'
import { applyCorrections } from '../../../../../lib/scorecard-ledger/corrections.mjs'
import { answerToCorrections } from '../../lib/queue/answer.mjs'
import { correctionsForAnswer, reviewQueue } from '../../lib/queue/reviewQueue.mjs'
import { defect } from '../metrics/fixtures.mjs'

const source = { kind: 'qa-test-run', ref: 't', hash: null, readAt: '2026-11-17T00:00:00Z' }
const issue = (issueId, date, facts = {}, extra = {}) => ({
  id: `run-finding:BCIN-9416-web:20261101-r:${issueId}`, lane: 'run-finding', date, project: 'BCIN', view: null, job: null, model: null, source,
  facts: {
    kind: 'finding', issueId, title: '[Grid] Sort order lost after page refresh', issueKind: 'confirmed', cases: ['TC-3'], severity: 'P2',
    verdict: null, jiraKey: null, jiraKeySource: null, planKey: 'BCIN-9416', feature: 'BCIN-9416-web', run: '20261101-r', inProgress: false, ...facts,
  },
  corrections: [], verdictOverride: null, ...extra,
})
const asOf = '2026-11-18'
const onFeature = (key, summary, facts = {}) => defect(key, { summary, labels: [], escapeFeature: 'BCIN-9416', ...facts })
const matchCards = (rows) => reviewQueue(rows, { asOf }).filter((i) => i.kind === 'finding-match')
const answer = (rows, item, ans) => answerToCorrections({
  rows, asOf, body: { itemId: item.id, answer: ans, reason: 'checked in Jira' }, now: () => '2026-11-18T00:00:00Z', newId: () => 'c1',
})

describe('match cards: when they appear', () => {
  it('a finished run issue with no key, 7 days on → one card; 6 days → none yet', () => {
    const rows = [issue('I-01', '2026-11-11'), { ...issue('I-02', '2026-11-12'), id: 'run-finding:x:I-02' }]
    const cards = matchCards(rows)
    expect(cards.map((c) => c.rowId)).toEqual(['run-finding:BCIN-9416-web:20261101-r:I-01'])
    expect(cards[0]).toMatchObject({ question: 'Which Jira defect is this?', title: 'BCIN-9416-web · I-01' })
    expect(cards[0].detail).toContain('Sort order lost after page refresh')
  })

  it('a key with no defect row from the run → a card; with a defect row → none', () => {
    const rows = [onFeature('BCIN-1', 'Something'), issue('I-01', '2026-11-01', { jiraKey: 'BCIN-404', jiraKeySource: 'issue-file' }),
      { ...issue('I-02', '2026-11-01', { jiraKey: 'BCIN-1', jiraKeySource: 'issue-file' }), id: 'run-finding:x:I-02' }]
    expect(matchCards(rows).map((c) => c.rowId)).toEqual(['run-finding:BCIN-9416-web:20261101-r:I-01'])
  })

  it('a run paused 7+ days ago is treated as done (owner default 2026-11-18); a running one is not', () => {
    const rows = [
      issue('I-01', '2026-11-01', { inProgress: true, runState: 'paused' }),
      { ...issue('I-02', '2026-11-01', { inProgress: true, runState: 'running' }), id: 'run-finding:x:I-02' },
      { ...issue('I-03', '2026-11-12', { inProgress: true, runState: 'paused' }), id: 'run-finding:x:I-03' },
    ]
    expect(matchCards(rows).map((c) => c.rowId)).toEqual(['run-finding:BCIN-9416-web:20261101-r:I-01'])
  })

  it('a run paused exactly 7 days ago gets a card', () => {
    expect(matchCards([issue('I-01', '2026-11-11', { inProgress: true, runState: 'paused' })]).map((c) => c.rowId))
      .toEqual(['run-finding:BCIN-9416-web:20261101-r:I-01'])
  })

  it('an unfinished run, a run verdict or an owner verdict → no card', () => {
    const rows = [
      issue('I-01', '2026-11-01', { inProgress: true }),
      { ...issue('I-02', '2026-11-01', { verdict: 'false-alarm' }), id: 'run-finding:x:I-02' },
      { ...issue('I-03', '2026-11-01', {}, { verdictOverride: 'real' }), id: 'run-finding:x:I-03' },
    ]
    expect(matchCards(rows)).toEqual([])
  })

  it('replaces the old real / not real card for the same finding', () => {
    expect(reviewQueue([issue('I-01', '2026-11-01')], { asOf }).map((i) => i.kind)).toEqual(['finding-match'])
  })
})

describe('match cards: candidates', () => {
  it('up to 3 defects on the same feature, ranked by title overlap, 0.3 or more only', () => {
    const rows = [
      onFeature('BCIN-10', 'Sort order lost after page refresh in grid', { escapeState: 'confirmed', missedAt: 'plan' }),
      onFeature('BCIN-11', 'Grid sort order wrong'),
      defect('BCIN-12', { summary: 'Sort order lost on refresh', featureKeys: ['BCIN-9416'] }),
      onFeature('BCIN-13', 'Page refresh loses sort and filter'),
      onFeature('BCIN-14', 'Login button misaligned completely'),
      defect('BCIN-15', { summary: 'Sort order lost after page refresh', escapeFeature: 'BCIN-1' }),
      issue('I-01', '2026-11-01'),
    ]
    const [card] = matchCards(rows)
    expect(card.candidates.map((c) => c.key)).toEqual(['BCIN-10', 'BCIN-12', 'BCIN-13'])
    expect(card.candidates[0]).toEqual({ key: 'BCIN-10', summary: 'Sort order lost after page refresh in grid', score: 1, escapeState: 'confirmed', missedAt: 'plan' })
    expect(card.candidates.every((c) => c.score >= 0.3)).toBe(true)
    expect(card.answers.map((a) => a.id)).toEqual(['same:BCIN-10', 'same:BCIN-12', 'same:BCIN-13', 'not-filed-real', 'not-real'])
  })

  it('tied scores keep a stable order (by key)', () => {
    const tied = ['BCIN-33', 'BCIN-31', 'BCIN-32'].map((k) => onFeature(k, 'Sort order lost after page refresh'))
    const forward = matchCards([...tied, issue('I-01', '2026-11-01')])[0].candidates.map((c) => c.key)
    const backward = matchCards([...tied].reverse().concat(issue('I-01', '2026-11-01')))[0].candidates.map((c) => c.key)
    expect(forward).toEqual(['BCIN-31', 'BCIN-32', 'BCIN-33'])
    expect(backward).toEqual(forward)
  })

  it('a finding with no plan key has no candidates and still gets its card', () => {
    const [card] = matchCards([onFeature('BCIN-10', 'Sort order lost after page refresh'), issue('I-01', '2026-11-01', { planKey: null })])
    expect(card.candidates).toEqual([])
    expect(card.answers.map((a) => a.id)).toEqual(['not-filed-real', 'not-real'])
  })

  it('no candidate → the card still offers Not filed, but real and Not real', () => {
    const [card] = matchCards([onFeature('BCIN-14', 'Login button misaligned completely'), issue('I-01', '2026-11-01')])
    expect(card.candidates).toEqual([])
    expect(card.answers).toEqual([{ id: 'not-filed-real', label: 'Not filed, but real' }, { id: 'not-real', label: 'Not real' }])
  })
})

describe('match cards: answers', () => {
  const rows = [onFeature('BCIN-10', 'Sort order lost after page refresh'), issue('I-01', '2026-11-01')]
  const [card] = matchCards(rows)
  const link = (key) => [{ field: 'facts.jiraKey', to: key }, { field: 'facts.jiraKeySource', to: 'owner' }]

  it('a candidate, or another typed key, links the finding with source owner', () => {
    expect(correctionsForAnswer(card, 'same:BCIN-10')).toEqual(link('BCIN-10'))
    expect(correctionsForAnswer(card, 'other:BCFR-6572')).toEqual(link('BCFR-6572'))
    expect(correctionsForAnswer(card, 'other:BC_FR2-1')).toEqual(link('BC_FR2-1'))
  })

  it('Not filed, but real / Not real → a verdict', () => {
    expect(correctionsForAnswer(card, 'not-filed-real')).toEqual([{ field: 'verdict', to: 'real' }])
    expect(correctionsForAnswer(card, 'not-real')).toEqual([{ field: 'verdict', to: 'not-real' }])
  })

  it('a key that is not a candidate under same: is not offered', () => {
    expect(correctionsForAnswer(card, 'same:BCIN-99')).toBeNull()
    expect(correctionsForAnswer(card, 'toString')).toBeNull()
  })

  it('an invalid typed key → 400 INVALID_JIRA_KEY and nothing written', () => {
    ['other:bcin-1', 'other:BCIN-', 'other:BCIN 1', 'other:', 'other:B-1', 'other:BCIN-1x'].forEach((ans) =>
      expect(answer(rows, card, ans)).toEqual({ ok: false, status: 400, error: 'INVALID_JIRA_KEY' }))
  })

  it('a typed key is trimmed first: " BCIN-1 " links BCIN-1', () => {
    expect(correctionsForAnswer(card, 'other: BCIN-1 ')).toEqual(link('BCIN-1'))
    const out = answer(rows, card, 'other: BCIN-1 ')
    expect(out.ok).toBe(true)
    expect(out.corrections.map((c) => c.to)).toEqual(['BCIN-1', 'owner'])
  })

  it('a run-local id typed as a key → 400 INVALID_JIRA_KEY', () => {
    ['other:TC-05', 'other:DC-1', 'other:I-03', 'other:X-01'].forEach((ans) =>
      expect(answer(rows, card, ans)).toEqual({ ok: false, status: 400, error: 'INVALID_JIRA_KEY' }))
  })

  it('a linked answer applies on read: the card drops out at once', () => {
    const out = answer(rows, card, 'same:BCIN-10')
    expect(out.ok).toBe(true)
    expect(out.corrections.map((c) => [c.rowId, c.field, c.to])).toEqual([[card.rowId, 'facts.jiraKey', 'BCIN-10'], [card.rowId, 'facts.jiraKeySource', 'owner']])
    expect(reviewQueue(applyCorrections(rows, out.corrections), { asOf })).toEqual([])
  })

  it('a verdict answer drops the card too', () => {
    const out = answer(rows, card, 'not-real')
    expect(reviewQueue(applyCorrections(rows, out.corrections), { asOf })).toEqual([])
  })

  it('a typed key with no defect row → the plain real / not real card follows, not the match card again', () => {
    const out = answer(rows, card, 'other:BCFR-6572')
    const after = reviewQueue(applyCorrections(rows, out.corrections), { asOf })
    expect(after.map((i) => i.kind)).toEqual(['finding-verdict'])
    expect(after[0].detail).toContain('BCFR-6572 not in the defect lane')
  })
})
