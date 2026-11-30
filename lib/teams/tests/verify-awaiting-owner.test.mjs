import { describe, it, expect } from 'vitest'
import { buildVerifyAwaitingOwnerCard } from '../templates/verify-awaiting-owner.mjs'

const BASE = 'https://jira.example.com'
const QUINN = { key: 'BCIN-1', summary: 'Grid totals wrong', owner: { displayName: 'Quinn QA', email: 'quinn@example.com' }, env: 'tec-l-1183620', build: '11.6.1200.0162' }
const DANA = { key: 'BCIN-2', summary: 'Export hangs', owner: { displayName: 'Dana Dev', email: null }, env: 'PQ2SM', build: null }
const NOBODY = { key: 'BCIN-3', summary: '', owner: null, env: null, build: null }

const text = (card) => JSON.stringify(card.body)

describe('buildVerifyAwaitingOwnerCard', () => {
  it('returns body, top-level actions and mention entities', () => {
    const card = buildVerifyAwaitingOwnerCard({ defects: [QUINN], jiraBaseUrl: BASE })
    expect(Array.isArray(card.body)).toBe(true)
    expect(card.actions).toEqual([])
    expect(Array.isArray(card.mentionEntities)).toBe(true)
  })

  it('titles the card with the count of defects awaiting their owner', () => {
    expect(text(buildVerifyAwaitingOwnerCard({ defects: [QUINN, DANA], jiraBaseUrl: BASE }))).toContain('2 defect(s) passed AI verification and await their owner')
  })

  it('one line per defect: key link, summary, owner, env and build', () => {
    const body = text(buildVerifyAwaitingOwnerCard({ defects: [DANA], jiraBaseUrl: BASE }))
    expect(body).toContain('[BCIN-2](https://jira.example.com/browse/BCIN-2)')
    expect(body).toContain('Export hangs')
    expect(body).toContain('Dana Dev')
    expect(body).toContain('PQ2SM')
    expect(body).toContain('build -')
  })

  it('each defect has its own Open in Jira action', () => {
    const card = buildVerifyAwaitingOwnerCard({ defects: [QUINN, DANA], jiraBaseUrl: BASE })
    const sets = card.body.filter((b) => b.type === 'ActionSet')
    expect(sets.map((s) => s.actions[0])).toEqual([
      { type: 'Action.OpenUrl', title: 'Open BCIN-1 in Jira', url: 'https://jira.example.com/browse/BCIN-1' },
      { type: 'Action.OpenUrl', title: 'Open BCIN-2 in Jira', url: 'https://jira.example.com/browse/BCIN-2' },
    ])
  })

  it('mentions the owner only when an email is known (V4.4)', () => {
    const card = buildVerifyAwaitingOwnerCard({ defects: [QUINN, DANA], jiraBaseUrl: BASE })
    expect(card.mentionEntities).toEqual([
      { type: 'mention', text: '<at>quinn@example.com</at>', mentioned: { id: 'quinn@example.com', name: 'Quinn QA' } },
    ])
    expect(text(card)).toContain('<at>quinn@example.com</at>')
    expect(text(card)).not.toContain('<at>Dana Dev</at>')
  })

  it('mentions the same owner once across defects', () => {
    const card = buildVerifyAwaitingOwnerCard({ defects: [QUINN, { ...QUINN, key: 'BCIN-9' }], jiraBaseUrl: BASE })
    expect(card.mentionEntities).toHaveLength(1)
  })

  it('a defect with no owner or summary still renders', () => {
    const body = text(buildVerifyAwaitingOwnerCard({ defects: [NOBODY], jiraBaseUrl: BASE }))
    expect(body).toContain('owner unknown')
    expect(body).toContain('[BCIN-3]')
  })

  it('does not mutate its input', () => {
    const defects = [QUINN]
    const copy = JSON.parse(JSON.stringify(defects))
    buildVerifyAwaitingOwnerCard({ defects, jiraBaseUrl: BASE })
    expect(defects).toEqual(copy)
  })
})
