import { it, expect } from 'vitest'
import { source, project, range, orders } from './fixtures/boundary.mjs'

const adf = text => ({ type: 'doc', version: 1, content: [{ type: 'paragraph', content: [{ type: 'text', text }] }] })
const bodies = [
  ['ai-verify: pass', adf('ai-verify: pass')],
  ['ai-verify: blocked env-down — wait', ' AI-VERIFY: BLOCKED ENV-DOWN -- wait  '],
  ['ai-verify: blocked unknown-code — note', adf('ai-verify: blocked unknown-code — note')],
  ['old unrelated text\nai-verify: pass', 'changed unrelated text\nai-verify: pass'],
  ['ai-verify: pass', { type: 'doc', content: [{ type: 'paragraph', content: [
    { type: 'text', text: 'unrelated content' }, { type: 'hardBreak' }, { type: 'text', text: 'ai-verify: pass' }] }] }],
]

it.each(bodies)('F4 parser-equivalent originals do not invent edits: %s', (before, after) => {
  const outcome = before.includes('blocked') ? 'blocked' : 'pass'
  const values = [source({ outcome, observed: '2026-10-28T00:00:00Z', sourceId: 'older' }),
    source({ outcome, observed: '2026-10-29T00:00:00Z', sourceId: 'newer' })]
  const observations = values.map((value, index) => ({ ...value, comments: { ...value.comments,
    entries: [{ ...value.comments.entries[0], body: index ? after : before }] } }))
  for (const order of orders(observations)) {
    const result = range(project(order)), winner = result.selectedIssues[0]
    expect(result.components[outcome]).toBe(1)
    expect(winner.eventTime).toBe('2026-10-27T02:00:00.000Z')
    expect(winner.originals).toHaveLength(2)
    expect(winner.proofRefs).toHaveLength(2)
    expect(result.details.every(detail => !detail.gaps.some(gap => gap.code === 'verification-comment-edited'))).toBe(true)
  }
})

it('F4 equivalent clocks/IDs and changed hash/source/key proof preserve aliases and refinement', () => {
  const partial = source({ terminal: false, comment: 17, observed: '2026-10-28T00:00:00Z', sourceId: 'old' })
  const complete = source({ comment: '17', observed: '2026-10-29T00:00:00Z', sourceId: 'new', created: '2026-10-27T02:00:00Z' })
  const newer = { ...complete, issue: { ...complete.issue, key: 'NEW-42' } }
  for (const order of orders([partial, newer])) {
    const result = range(project(order)), winner = result.selectedIssues[0]
    expect(result.components.pass).toBe(1)
    expect(winner.identity.currentKey).toBe('NEW-42')
    expect(winner.identity.aliases.map(alias => alias.key).sort()).toEqual(['NEW-42', 'QA-42'])
    expect(winner.originals).toHaveLength(2)
    expect(winner.proofRefs).toHaveLength(2)
    expect(result.details.find(detail => detail.original === partial).selection).toBe('superseded-partial-proof')
  }
})

it('F4 unrelated nonverification comment edits cannot change the selected verification', () => {
  const values = ['old unrelated note', 'changed unrelated note'].map((body, index) => {
    const value = source({ observed: index ? '2026-10-29T00:00:00Z' : '2026-10-28T00:00:00Z' })
    return { ...value, comments: { ...value.comments, entries: [...value.comments.entries,
      { id: 'unrelated', created: '2026-10-27T11:00:00+0800', body }] } }
  })
  for (const order of orders(values)) expect(range(project(order)).components.pass).toBe(1)
})

it('F4 same-owner trusted normalized raw revisions/correction/clear never imply original comment edits', () => {
  const events = project([source({ recordId: 'owner', observed: '2026-10-28T00:00:00Z' }), source({ recordId: 'owner' })])
  const revised = [events[0], { ...events[1], outcome: 'blocked', code: 'env-down', note: 'trusted normalized revision' }]
  for (const corrected of [false, true]) {
    const values = revised.map(event => corrected ? { ...event, effective: { ownerRecordId: 'owner', outcome: 'failed',
      code: 'fix-not-working', note: 'retained correction' } } : event)
    for (const order of orders(values)) {
      const result = range(order), winner = result.selectedIssues[0]
      expect(result.components[corrected ? 'failed' : 'blocked']).toBe(1)
      expect(winner).toMatchObject({ recordId: 'owner', eventTime: '2026-10-27T02:00:00.000Z', rawOutcome: 'blocked' })
      expect(winner.originals).toHaveLength(2)
      expect(winner.gaps).toEqual([])
    }
  }
})
