import { describe, expect, it } from 'vitest'
import {
  extractJiraAttachments,
  validateJiraAttachments,
} from '../../lib/intake/jira-attachments.mjs'

const attachment = { id: '101', filename: 'customer-log.txt', mimeType: 'text/plain', size: 10 }

describe('Jira attachment extraction', () => {
  it.each([
    [{ fields: { attachment: [attachment] } }],
    [{ issue: { fields: { attachment: [attachment] } } }],
  ])('extracts only documented Jira attachment shapes', (snapshot) => {
    expect(extractJiraAttachments(snapshot)).toEqual([attachment])
    expect(validateJiraAttachments(snapshot)).toEqual({ valid: true, attachments: [attachment], errors: [] })
  })

  it('accepts direct and wrapped arrays only when semantically identical', () => {
    const direct = [{ id: '101', filename: 'customer-log.txt', size: 10, mimeType: 'text/plain' }]
    const wrapped = [{ filename: 'customer-log.txt', id: '101', mimeType: 'text/plain', size: 10 }]

    expect(extractJiraAttachments({ fields: { attachment: direct }, issue: { fields: { attachment: wrapped } } }))
      .toEqual(direct)
  })

  it('rejects conflicting direct and wrapped attachment arrays', () => {
    const snapshot = { fields: { attachment: [] }, issue: { fields: { attachment: [attachment] } } }

    expect(validateJiraAttachments(snapshot)).toMatchObject({
      valid: false,
      errors: ['direct and wrapped Jira attachment arrays conflict'],
    })
    expect(() => extractJiraAttachments(snapshot)).toThrow('direct and wrapped Jira attachment arrays conflict')
  })

  it.each([
    [{}, 'Jira snapshot must contain fields.attachment or issue.fields.attachment'],
    [{ fields: {} }, 'Jira snapshot must contain fields.attachment or issue.fields.attachment'],
    [{ issue: { attachments: [attachment] } }, 'Jira snapshot must contain fields.attachment or issue.fields.attachment'],
    [{ fields: { attachment: {} } }, 'Jira attachment collection must be an array'],
    [{ issue: { fields: { attachment: 'none' } } }, 'Jira attachment collection must be an array'],
    [{ fields: { attachment: [{ id: '', filename: 'log.txt' }] } }, 'Jira attachment at index 0 requires a non-empty id'],
    [{ fields: { attachment: [{ id: '101', filename: '' }] } }, 'Jira attachment at index 0 requires a non-empty filename'],
  ])('fails closed for malformed snapshot shape', (snapshot, error) => {
    expect(validateJiraAttachments(snapshot)).toMatchObject({ valid: false, errors: [error] })
    expect(() => extractJiraAttachments(snapshot)).toThrow(error)
  })
})
