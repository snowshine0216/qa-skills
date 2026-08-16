import { describe, expect, it } from 'vitest'
import {
  affectedCustomersText, assigneePresentation, keyTrail, latestStatusText,
  mentionDisplayNames, movedOutOfScope,
} from '../../lib/view/presentation.mjs'

describe('presentation overlay', () => {
  it('keeps the live Affected Customers field text', () => {
    expect(affectedCustomersText('{Emirates - CS1055286}')).toBe('{Emirates - CS1055286}')
    expect(affectedCustomersText([{ value: '{Acme - CS1}' }, { value: '{Beta - CS2}' }]))
      .toBe('{Acme - CS1}, {Beta - CS2}')
    expect(affectedCustomersText(null)).toBe(null)
  })

  it('reads mention display names from Jira ADF', () => {
    expect(mentionDisplayNames({
      type: 'doc',
      content: [{
        type: 'paragraph',
        content: [
          { type: 'text', text: 'Please see ' },
          { type: 'mention', attrs: { id: 'abc', text: '@Pat Chen' } },
          { type: 'text', text: ' and ' },
          { type: 'mention', attrs: { id: 'def', text: '@Yaolli' } },
        ],
      }],
    })).toEqual(['Pat Chen', 'Yaolli'])
  })

  it('joins origin and current keys and detects moved-out projects', () => {
    expect(keyTrail({ originIssueKey: 'BCED-6813', currentIssueKey: 'AHSC-3452' }))
      .toBe('BCED-6813 → AHSC-3452')
    expect(keyTrail({ originIssueKey: 'BCDA-10857', currentIssueKey: 'BCDA-10857' }))
      .toBe('BCDA-10857')
    expect(movedOutOfScope('AHSC')).toBe(true)
    expect(movedOutOfScope('BCDA')).toBe(false)
  })

  it('uses Jira display name for assignees', () => {
    expect(assigneePresentation({
      accountId: 'acc-1', displayName: 'Pat Chen',
    })).toEqual({ accountId: 'acc-1', displayName: 'Pat Chen' })
    expect(assigneePresentation({
      accountId: 'acc-1', identityNames: { 'acc-1': 'Pat Chen' },
    }).displayName).toBe('Pat Chen')
    expect(assigneePresentation({})).toBe(null)
  })

  it('reads latest status labels', () => {
    expect(latestStatusText({ value: 'C5 - Dev Evaluation' })).toBe('C5 - Dev Evaluation')
    expect(latestStatusText('Waiting customer')).toBe('Waiting customer')
  })

  it('reads Affected Customers and latest status from Atlassian ADF', () => {
    const customers = {
      type: 'doc',
      content: [{
        type: 'paragraph',
        content: [{ type: 'text', text: '{Emirates - CS1055286}' }],
      }],
    }
    const status = {
      type: 'doc',
      content: [{
        type: 'paragraph',
        content: [{ type: 'text', text: '  C5 - Dev Evaluation  ' }],
      }],
    }
    expect(affectedCustomersText(customers)).toBe('{Emirates - CS1055286}')
    expect(latestStatusText(status)).toBe('C5 - Dev Evaluation')
    expect(affectedCustomersText({ type: 'doc', content: [] })).toBe(null)
  })
})
