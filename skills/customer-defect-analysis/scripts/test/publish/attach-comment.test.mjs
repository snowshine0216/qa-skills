import { describe, expect, it } from 'vitest'
import {
  assertSafeFilenames,
  attachmentUrl,
  commentPayload,
  commentUrl,
} from '../../lib/publish/attach-comment.mjs'

describe('attachmentUrl', () => {
  it('builds the Jira API v3 attachments URL', () => {
    expect(attachmentUrl('https://example.atlassian.net', 'BCFR-5960')).toBe(
      'https://example.atlassian.net/rest/api/3/issue/BCFR-5960/attachments',
    )
  })
})

describe('commentUrl', () => {
  it('builds the Jira API v2 comment URL', () => {
    expect(commentUrl('https://example.atlassian.net', 'BCFR-5960')).toBe(
      'https://example.atlassian.net/rest/api/2/issue/BCFR-5960/comment',
    )
  })
})

describe('commentPayload', () => {
  it('wraps wiki markup in a v2 body object', () => {
    expect(commentPayload('h2. Title\n\nFinding')).toEqual({
      body: 'h2. Title\n\nFinding',
    })
  })
})

describe('assertSafeFilenames', () => {
  it('accepts relative filenames', () => {
    expect(() => assertSafeFilenames(['shot1.png', 'customer-env/shot2.png'])).not.toThrow()
  })

  it('throws when a path contains ..', () => {
    expect(() => assertSafeFilenames(['../secret.png'])).toThrow()
    expect(() => assertSafeFilenames(['foo/../bar.png'])).toThrow()
  })

  it('accepts an otherwise-safe absolute path', () => {
    expect(() => assertSafeFilenames(['/tmp/shot1.png'])).not.toThrow()
  })

  it('throws when an absolute path contains ..', () => {
    expect(() => assertSafeFilenames(['/tmp/../secret.png'])).toThrow(/Unsafe filename/)
  })

  it('throws on curl -F filename spoof', () => {
    expect(() => assertSafeFilenames(['shot.png;filename=invoice.exe'])).toThrow()
  })

  it('throws on a wiki thumbnail pipe', () => {
    expect(() => assertSafeFilenames(['shot|thumb.png'])).toThrow()
  })

  it('throws on a bang character', () => {
    expect(() => assertSafeFilenames(['shot!.png'])).toThrow()
  })

  it('throws on a name containing a newline', () => {
    expect(() => assertSafeFilenames(['shot\n.png'])).toThrow()
  })
})
