import { describe, expect, it } from 'vitest'
import { applyCorrections } from '../../../../../lib/scorecard-ledger/corrections.mjs'
import { ESCAPE_STEPS } from '../../lib/queue/escapeItems.mjs'
import { correctionsForAnswer, reviewQueue } from '../../lib/queue/reviewQueue.mjs'
import { codebookOrNull } from '../../lib/metrics/codebook.mjs'

const source = { kind: 'test', ref: 't', hash: null, readAt: '2026-11-14T00:00:00Z' }
const row = (lane, id, facts, extra = {}) => ({ id: `${lane}:${id}`, lane, date: '2026-10-10', project: 'BCIN', view: null, job: null, model: null, source, facts, corrections: [], verdictOverride: null, ...extra })
const defect = (key, escape, facts = {}) => row('defect', key, {
  labels: [], resolution: null, regression: 'new-feature', created: '2026-10-10T08:00:00.000Z',
  escapeFeature: 'BCIN-100', escapeCustomer: false, escapeLabelInJira: false, ...escape, ...facts,
})
const finding = (jiraKey) => row('run-finding', `BCIN-100:r1:${jiraKey}`, { kind: 'finding', jiraKey })
let n = 0
const correction = (rowId, c) => ({ id: `c-${(n += 1)}`, rowId, from: null, reason: 'r', actor: 'owner', at: `2026-11-17T00:00:${String(n).padStart(2, '0')}.000Z`, ...c })
const answer = (rows, item, answerId) =>
  applyCorrections(rows, correctionsForAnswer(item, answerId).map((c) => correction(item.rowId, c)))
const escapeKinds = (items) => items.filter((i) => i.kind.startsWith('escape-'))

describe('ESCAPE_STEPS: the step answers, shared by the queue, the label write and the UI', () => {
  it('lists the five steps in order with their missedAt value and label, frozen', () => {
    expect(ESCAPE_STEPS.map((s) => [s.answer, s.missedAt, s.label])).toEqual([
      ['missed-plan', 'plan', 'Missed: not in the plan'],
      ['missed-run', 'run', 'Missed: run passed or skipped it'],
      ['missed-misclassified', 'misclassified', 'Missed: run misclassified it'],
      ['missed-filing', 'filing', 'Missed: found but not filed'],
      ['out-of-reach', 'out-of-reach', 'Out of reach'],
    ])
    expect(Object.isFrozen(ESCAPE_STEPS)).toBe(true)
    expect(ESCAPE_STEPS.every(Object.isFrozen)).toBe(true)
  })
})

describe('reviewQueue: escape candidates (SPEC-stage-3 §3)', () => {
  const rows = [defect('BCIN-7', { escapeState: 'candidate' })]
  const [item] = reviewQueue(rows)

  it('asks whether the AI missed each candidate, after the existing kinds', () => {
    const mixed = [row('defect', 'BCIN-1', { labels: ['ai-filed'], resolution: 'Will Not Fix', mergedPrs: 1 }), ...rows]
    expect(reviewQueue(mixed).map((i) => [i.kind, i.rowId])).toEqual([['defect-verdict', 'defect:BCIN-1'], ['escape-candidate', 'defect:BCIN-7']])
    expect(item).toMatchObject({
      id: 'escape-candidate:defect:BCIN-7', title: 'BCIN-7', question: 'Did the AI miss this defect?',
      detail: 'Feature BCIN-100 · created 2026-10-10 · Regression new-feature · no run finding', feature: 'BCIN-100', customer: false,
    })
    expect(item.answers).toEqual([...ESCAPE_STEPS.map((s) => ({ id: s.answer, label: s.label })), { id: 'not-escape', label: 'Not an escape' }])
  })

  it('a step answer confirms the escape and records where it slipped; the card drops out', () => {
    expect(correctionsForAnswer(item, 'missed-run')).toEqual([{ field: 'facts.escapeState', to: 'confirmed' }, { field: 'facts.missedAt', to: 'run' }])
    const after = answer(rows, item, 'missed-run')
    expect(after[0].facts).toMatchObject({ escapeState: 'confirmed', missedAt: 'run' })
    expect(escapeKinds(reviewQueue(after))).toEqual([])
  })

  it('not-escape rejects it, and a later collect (still candidate in the source) does not bring it back', () => {
    expect(correctionsForAnswer(item, 'not-escape')).toEqual([{ field: 'facts.escapeState', to: 'rejected' }])
    const rejected = answer(rows, item, 'not-escape')
    expect(escapeKinds(reviewQueue(rejected))).toEqual([])
    const recollected = applyCorrections([defect('BCIN-7', { escapeState: 'candidate' }, { labels: ['x'] })], rejected[0].corrections)
    expect(escapeKinds(reviewQueue(recollected))).toEqual([])
  })

  it('shows customer escape, a missing Regression, and whether a run reported the key', () => {
    const customer = defect('BCIN-8', { escapeState: 'candidate', escapeCustomer: true }, { regression: null })
    const [c] = reviewQueue([customer, finding('BCIN-8'), finding('BCIN-9')])
    expect(c.detail).toBe('Feature BCIN-100 · created 2026-10-10 · Regression — · customer escape · the run reported it')
    expect(c.customer).toBe(true)
  })

  it('ai-found, rejected and unmarked defects get no escape card', () => {
    const quiet = [
      defect('BCIN-11', { escapeState: 'ai-found' }, { labels: ['ai-filed'], resolution: 'Done', mergedPrs: 1 }),
      defect('BCIN-12', { escapeState: 'rejected' }),
      row('defect', 'BCIN-13', { labels: [], resolution: 'Done' }),
    ]
    expect(escapeKinds(reviewQueue(quiet))).toEqual([])
  })
})

describe('reviewQueue: confirmed escapes with no step (self-labelled ai-missed)', () => {
  const rows = [defect('BCIN-20', { escapeState: 'confirmed', escapeLabelInJira: true })]
  const items = reviewQueue(rows)

  it('asks only where the AI missed it: the five steps, no not-escape', () => {
    expect(items.map((i) => [i.kind, i.title, i.question])).toEqual([['escape-reason', 'BCIN-20', 'Where did the AI miss this defect?']])
    expect(items[0].answers.map((a) => a.id)).toEqual(ESCAPE_STEPS.map((s) => s.answer))
    expect(items[0].detail).toBe('Feature BCIN-100 · created 2026-10-10 · Regression new-feature · no run finding')
    expect(correctionsForAnswer(items[0], 'not-escape')).toBeNull()
    expect(correctionsForAnswer(items[0], 'toString')).toBeNull()
  })

  it('a step answer records missedAt only, and the card drops out', () => {
    expect(correctionsForAnswer(items[0], 'missed-plan')).toEqual([{ field: 'facts.missedAt', to: 'plan' }])
    expect(escapeKinds(reviewQueue(answer(rows, items[0], 'missed-plan')))).toEqual([])
  })

  it('a confirmed escape that already has a step is not asked', () => {
    expect(escapeKinds(reviewQueue([defect('BCIN-21', { escapeState: 'confirmed', missedAt: 'filing' })]))).toEqual([])
  })
})

describe('reviewQueue: escape-label-retry (the ai-missed label is not in Jira yet)', () => {
  const confirmed = (key, facts = {}) => defect(key, { escapeState: 'confirmed', missedAt: 'run', ...facts })
  const write = (key, ok, code) => ({ at: '2026-11-17T00:00:00.000Z', key, label: 'ai-missed', ok, code })
  const retries = (rows, jiraWrites) => reviewQueue(rows, { jiraWrites }).filter((i) => i.kind === 'escape-label-retry')

  it('one card per confirmed escape whose last write failed, naming the code; Retry records nothing', () => {
    const [item] = retries([confirmed('BCIN-30')], [write('BCIN-30', false, 'AUTH')])
    expect(item).toMatchObject({
      id: 'escape-label-retry:defect:BCIN-30', title: 'BCIN-30', question: 'The ai-missed label is not in Jira yet.',
      detail: 'Feature BCIN-100 · created 2026-10-10 · Regression new-feature · no run finding · last write failed (AUTH)',
      answers: [{ id: 'retry', label: 'Retry' }],
    })
    expect(item).not.toHaveProperty('labelCode')
    expect(correctionsForAnswer(item, 'retry')).toEqual([])
    expect(correctionsForAnswer(item, 'missed-run')).toBeNull()
  })

  it('a preview record says "not written (preview)"', () => {
    const [item] = retries([confirmed('BCIN-31')], [write('BCIN-31', false, 'PREVIEW_ROOT')])
    expect(item.detail).toMatch(/ · not written \(preview\)$/)
  })

  it('only the latest record counts: a later success clears the card, a later failure brings it back', () => {
    expect(retries([confirmed('BCIN-32')], [write('BCIN-32', false, 'AUTH'), write('BCIN-32', true, null)])).toEqual([])
    expect(retries([confirmed('BCIN-32')], [write('BCIN-32', true, null), write('BCIN-32', false, 'NETWORK')]).map((i) => i.detail)).toEqual([expect.stringMatching(/last write failed \(NETWORK\)$/)])
  })

  it('no card without a write record, once Jira shows the label, or for an escape that is not confirmed', () => {
    expect(retries([confirmed('BCIN-33')], [])).toEqual([])
    expect(retries([confirmed('BCIN-34', { escapeLabelInJira: true })], [write('BCIN-34', false, 'AUTH')])).toEqual([])
    expect(retries([defect('BCIN-35', { escapeState: 'rejected' })], [write('BCIN-35', false, 'AUTH')])).toEqual([])
    expect(retries([confirmed('BCIN-36')], [write('BCIN-99', false, 'AUTH')])).toEqual([])
    expect(retries([confirmed('BCIN-37')], undefined)).toEqual([])
  })
})

describe('reviewQueue: escape-code (once a signed codebook exists)', () => {
  const codebook = codebookOrNull('| code | label | definition |\n|---|---|---|\n| stale-plan | Stale plan | d |\n| env-gap | Environment gap | d |\n\nSigned: owner, 2026-11-20')
  const reasoned = (r, reason) => applyCorrections([r], [correction(r.id, { field: 'facts.missedAt', to: r.facts.missedAt, reason })])[0]
  const confirmed = (key, facts = {}) => defect(key, { escapeState: 'confirmed', missedAt: 'plan', ...facts })
  const codeItems = (rows, options) => reviewQueue(rows, options).filter((i) => i.kind === 'escape-code')

  it('is absent without a codebook', () => {
    expect(codeItems([confirmed('BCIN-40')])).toEqual([])
    expect(codeItems([confirmed('BCIN-40')], { codebook: null })).toEqual([])
  })

  it('asks which kind of miss, showing missed at and the latest reason, one answer per code', () => {
    const [item] = codeItems([reasoned(confirmed('BCIN-41'), 'plan was written before the redesign')], { codebook })
    expect(item).toMatchObject({
      id: 'escape-code:defect:BCIN-41', title: 'BCIN-41', question: 'Which kind of miss is this?',
      detail: 'Feature BCIN-100 · created 2026-10-10 · Regression new-feature · no run finding · missed at plan · reason: plan was written before the redesign',
      answers: [{ id: 'stale-plan', label: 'Stale plan' }, { id: 'env-gap', label: 'Environment gap' }],
    })
    expect(codeItems([confirmed('BCIN-42', { missedAt: undefined })], { codebook })[0].detail).toMatch(/ · missed at not given$/)
  })

  it('an answer sets facts.escapeCode, and the card drops out; an unoffered code is refused', () => {
    const rows = [confirmed('BCIN-43')]
    const [item] = codeItems(rows, { codebook })
    expect(correctionsForAnswer(item, 'env-gap')).toEqual([{ field: 'facts.escapeCode', to: 'env-gap' }])
    expect(correctionsForAnswer(item, 'made-up')).toBeNull()
    expect(correctionsForAnswer(item, 'toString')).toBeNull()
    const after = answer(rows, item, 'env-gap')
    expect(after[0].facts.escapeCode).toBe('env-gap')
    expect(codeItems(after, { codebook })).toEqual([])
  })

  it('coding an escape does not replace its reason: a retired code card still shows the missed-at reason', () => {
    const coded = applyCorrections([confirmed('BCIN-48')], [
      correction('defect:BCIN-48', { field: 'facts.missedAt', to: 'plan', reason: 'no export scenario' }),
      correction('defect:BCIN-48', { field: 'facts.escapeCode', to: 'gone', reason: 'coded under the old book' }),
    ])
    expect(codeItems(coded, { codebook })[0].detail).toMatch(/ · reason: no export scenario$/)
  })

  it('a retired code is asked again; candidates, rejected and coded escapes are not', () => {
    expect(codeItems([confirmed('BCIN-44', { escapeCode: 'gone' })], { codebook }).map((i) => i.title)).toEqual(['BCIN-44'])
    const quiet = [defect('BCIN-45', { escapeState: 'candidate' }), defect('BCIN-46', { escapeState: 'rejected' }), confirmed('BCIN-47', { escapeCode: 'stale-plan' })]
    expect(codeItems(quiet, { codebook })).toEqual([])
  })
})
