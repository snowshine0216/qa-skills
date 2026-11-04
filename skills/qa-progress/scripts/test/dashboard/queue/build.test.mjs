import { describe, expect, it } from 'vitest'
import { confirmationQueue } from '../../../lib/dashboard/queue/build.mjs'
import { currentFactsDigest } from '../../../lib/dashboard/pr-measures/local-confirmation.mjs'

// M4: one "Needs your confirmation" list, built only from what the calendar body already holds.
const range = { startDate: '2026-10-22', endDate: '2026-11-04', days: ['2026-10-22'] }
const facts = (number, extra = {}) => ({ title: `PR ${number}`, headRef: `branch-${number}`, detail: { state: 'ok' },
  resultsBlock: { state: 'absent' }, suggested: { kind: 'ai-fix', humanAssisted: false, loc: 12, tcsFixedCount: 2, tcsNotFixedCount: 0 },
  factsDigest: 'sealed', ...extra })
const pr = (number, state = 'none', extra = {}) => ({ recordId: `pr:${number}`, repository: 'mstr-kiai/web-dossier', number,
  mergedAt: '2026-10-27T03:50:49.000Z', state: 'closed', draft: false, facts: facts(number), suggested: facts(number).suggested,
  confirmation: { state, answer: null, revision: null, recordedAt: null, gap: null }, ...extra })
const rttEvent = (key, gaps = [], extra = {}) => ({ recordId: `rtt:${key}`, eventId: `rtt:site:${key}:comment:1`, key, selection: 'qualified',
  identity: { site: 'site' }, gaps, proofRefs: [{ kind: 'retained-original', sourceId: 'jira-rtt:abc' }], ...extra })
const body = (extra = {}) => ({ range, areas: [], setup: [], untimed: [], corrections: [], targets: [],
  rtt: { details: [] }, pr: { span: { exclusions: [] }, details: [] }, quality: { span: { rows: [] } },
  attribution: { span: { rows: [], missCheck: { pending: [] }, unjoinedAnswers: [], ledgers: [] } }, ...extra })
const group = (queue, kind) => queue.groups.find(entry => entry.kind === kind)

describe('confirmationQueue', () => {
  it('is empty, with a zero total, when nothing needs the owner', () => {
    const queue = confirmationQueue(body({ setup: [{ id: 'jira-rtt-verification' }] }))
    expect(queue).toEqual({ schema: 'qa-progress-confirmation-queue/v1', total: 0, groups: [] })
  })

  it('lists every in-range unconfirmed merged PR with a Confirm action bound to its current facts', () => {
    const details = [pr(25151), pr(25273, 'stale'), pr(25280, 'confirmed'), pr(11371)]
    const exclusions = [{ recordId: 'pr:25151', state: 'none' }, { recordId: 'pr:25273', state: 'stale' }]
    const queue = confirmationQueue(body({ pr: { span: { exclusions }, details } }))
    const prs = group(queue, 'pr-confirmation')
    expect(prs.count).toBe(2)
    expect(prs.items.map(item => item.key)).toEqual(['mstr-kiai/web-dossier#25151', 'mstr-kiai/web-dossier#25273'])
    expect(prs.items[0].action).toEqual({ type: 'confirm', recordId: 'pr:25151', repository: 'mstr-kiai/web-dossier', number: 25151,
      factsDigest: currentFactsDigest(details[0]), suggested: details[0].suggested, expectedRevision: 0 })
    expect(prs.items[1].detail).toContain('facts changed')
  })

  it('notes the PR confirmation coverage KPI on the PR group', () => {
    const span = { exclusions: [{ recordId: 'pr:1', state: 'none' }], confirmationCoverage: { k: 3, n: 5 } }
    const queue = confirmationQueue(body({ pr: { span, details: [pr(1)] } }))
    expect(group(queue, 'pr-confirmation').note).toBe('Confirmation coverage: 3 of 5 in-range merged PRs confirmed.')
  })

  it('re-confirms a stale dashboard answer against its saved revision', () => {
    const stale = pr(25151, 'stale', { confirmation: { state: 'stale', source: 'dashboard', revision: 2, answer: {}, gap: null } })
    const queue = confirmationQueue(body({ pr: { span: { exclusions: [{ recordId: 'pr:25151', state: 'stale' }] }, details: [stale] } }))
    expect(group(queue, 'pr-confirmation').items[0].action.expectedRevision).toBe(2)
  })

  it('gives a PR that was never read an Open trace action instead of Confirm', () => {
    const unread = pr(25300, 'none', { facts: null })
    const queue = confirmationQueue(body({ pr: { span: { exclusions: [{ recordId: 'pr:25300', state: 'none' }] }, details: [unread] } }))
    expect(group(queue, 'pr-confirmation').items[0].action.type).toBe('trace')
  })

  it('lists untimed records and label/comment conflicts with an Open trace action', () => {
    const untimed = [{ id: 'rtt:unproven:1', key: 'BCIN-1', stream: 'rtt', kind: 'verification', eligibility: { reason: 'EVENT_TIME_MISSING' } }]
    const details = [rttEvent('BCIN-2', [{ code: 'verification-label-conflict' }]), rttEvent('BCIN-2', [{ code: 'verification-label-conflict' }]),
      rttEvent('BCIN-3', [{ code: 'comments-truncated' }]), rttEvent('BCIN-4', [{ code: 'legacy-copy-outcome-conflict' }])]
    const queue = confirmationQueue(body({ untimed, rtt: { details } }))
    expect(group(queue, 'untimed').items).toEqual([expect.objectContaining({ key: 'BCIN-1', area: 'RTT',
      action: { type: 'trace', trace: { kind: 'rtt', recordId: 'rtt:unproven:1', selection: 'untimed', gaps: [{ code: 'EVENT_TIME_MISSING' }] } } })])
    const conflicts = group(queue, 'label-conflict')
    expect(conflicts.items.map(item => item.key)).toEqual(['BCIN-2', 'BCIN-4'])
    expect(conflicts.items[0].action.trace).toMatchObject({ kind: 'rtt', eventId: 'rtt:site:BCIN-2:comment:1', sourceId: 'jira-rtt:abc' })
  })

  it('asks for a target only for installed areas with no target anywhere in the view', () => {
    const areas = [{ id: 'rtt', name: 'RTT verification', metricId: 'rtt-outcomes', unit: 'qualifying issues in selected range' },
      { id: 'script-fix', name: 'Script outcomes', metricId: 'script-outcomes', unit: 'job/build/TC outcomes' }]
    const queue = confirmationQueue(body({ areas, setup: [{ id: 'script-outcomes' }] }))
    expect(group(queue, 'unset-target').items).toEqual([expect.objectContaining({ key: 'RTT verification',
      action: { type: 'target', metricId: 'rtt-outcomes', unit: 'qualifying issues in selected range', effectiveDate: '2026-10-22' } })])
    const set = confirmationQueue(body({ areas, setup: [{ id: 'script-outcomes' }],
      targets: [{ metricId: 'rtt-outcomes', start: '2026-10-22', end: '2026-11-05', target: 0.8 }] }))
    expect(group(set, 'unset-target')).toBeUndefined()
  })

  it('lists candidates awaiting a verdict and stale corrections with a Correct action', () => {
    const rows = [{ recordId: 'cand:1', run: 'run-1', id: 'C1', value: { verdict: '', reason: '' } },
      { recordId: 'cand:2', run: 'run-1', id: 'C2', value: { verdict: 'real', reason: 'x' } }]
    const corrections = [{ recordId: 'rtt:BCIN-9', key: 'BCIN-9', reason: 'raw-value-changed', rawValue: 'ai-verify-failed', baselineRawValue: 'ai-verify-pass' }]
    const queue = confirmationQueue(body({ quality: { span: { rows } }, corrections }))
    expect(group(queue, 'candidate-verdict').items).toEqual([expect.objectContaining({ key: 'run-1 / C1', action: { type: 'correct', recordId: 'cand:1' } })])
    expect(group(queue, 'stale-correction').items[0]).toMatchObject({ key: 'BCIN-9', action: { type: 'correct', recordId: 'rtt:BCIN-9' } })
  })

  it('lists attribution issues awaiting an owner answer with the ledger action as the group note', () => {
    const rows = [{ key: 'BCIN-10401', provider: 'site.example', rawLabels: [], missCheck: true, answered: false }]
    const ledgers = [{ family: 'ai-close-confirmations', state: 'not-created', answers: 0, action: 'Run `qa-progress confirm-batch`.' }]
    const queue = confirmationQueue(body({ attribution: { span: { rows, missCheck: { pending: ['BCIN-10401'] }, unjoinedAnswers: [], ledgers } } }))
    const answers = group(queue, 'attribution-answer')
    expect(answers.note).toBe('Run `qa-progress confirm-batch`.')
    expect(answers.items[0]).toMatchObject({ key: 'BCIN-10401',
      action: { type: 'trace', trace: { kind: 'attribution', url: 'https://site.example/browse/BCIN-10401', labels: [] } } })
  })

  it('totals every group and keeps a fixed group order', () => {
    const queue = confirmationQueue(body({ untimed: [{ id: 'r', key: 'K', stream: 'rtt', eligibility: {} }],
      pr: { span: { exclusions: [{ recordId: 'pr:1', state: 'none' }] }, details: [pr(1)] } }))
    expect(queue.groups.map(entry => entry.kind)).toEqual(['untimed', 'pr-confirmation'])
    expect(queue.total).toBe(2)
  })
})
