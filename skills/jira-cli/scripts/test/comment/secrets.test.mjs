import { describe, expect, it } from 'vitest'
import { buildEvidenceCommentHtml } from '../../lib/comment/evidence.mjs'
import { assertSafeCommentText } from '../../lib/comment/secrets.mjs'

const safe = {
  to: [{ id: '557058:b64c7bdb-467c-45c2-b768-25e219dec3cc', name: 'Mengya Peng' }],
  opening: 'validation complete.',
  verdict: {
    tone: 'success',
    status: { text: 'Pass', color: 'green' },
    summary: 'safe summary',
  },
  contextParagraphs: [],
  tables: [],
  screenshots: [],
}

describe('assertSafeCommentText', () => {
  it('throws on a local /Users/ path in a caption', () => {
    expect(() => buildEvidenceCommentHtml({
      ...safe,
      screenshots: [{
        id: 'a7c0bdd8-21e4-4eb5-89d2-b7f25cc999c3',
        collection: 'upload-user-collection--958473222',
        caption: '/Users/foo.png',
      }],
    })).toThrow(/\/Users\//)
  })

  it('throws on password=secret', () => {
    expect(() => assertSafeCommentText('password=secret')).toThrow(/password=/i)
    expect(() => buildEvidenceCommentHtml({
      ...safe,
      opening: 'password=secret',
    })).toThrow(/password=/i)
  })

  it('throws on Password=secret and other denylist key=value forms', () => {
    expect(() => assertSafeCommentText('Password=secret')).toThrow(/password=/i)
    expect(() => assertSafeCommentText('password = secret')).toThrow(/password=/i)
    expect(() => assertSafeCommentText('api_key=abc')).toThrow(/api_key=/i)
    expect(() => assertSafeCommentText('api_token = abc')).toThrow(/api_token=/i)
    expect(() => assertSafeCommentText('token=abc')).toThrow(/token=/i)
  })

  it('throws on webhook hosts and home/temp paths', () => {
    expect(() => assertSafeCommentText('https://webhook.office.com/webhookb2/x')).toThrow(
      /webhook\.office\.com/i,
    )
    expect(() => assertSafeCommentText('https://hooks.slack.com/services/x')).toThrow(
      /hooks\.slack\.com/i,
    )
    expect(() => assertSafeCommentText('/tmp/secret.env')).toThrow(/\/tmp\//)
    expect(() => assertSafeCommentText('C:\\Users\\foo\\secret.txt')).toThrow(/C:\\Users/i)
  })

  it('allows a GitHub https URL', () => {
    expect(() => assertSafeCommentText(
      'https://github.com/mstr-kiai/mojojs/pull/10173',
    )).not.toThrow()
    expect(() => buildEvidenceCommentHtml({
      ...safe,
      contextParagraphs: [[
        { type: 'smartLink', href: 'https://github.com/mstr-kiai/mojojs/pull/10173' },
        { type: 'text', text: ' on tec-l-1183620' },
      ]],
    })).not.toThrow()
  })
})
