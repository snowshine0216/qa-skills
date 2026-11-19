import { describe, it, expect } from 'vitest'
import { redactConsoleText, redactSecrets, capBytes, sliceLines, excerptOfRanges, EXCERPT_MAX_BYTES } from '../../../lib/adapters/wdio-jenkins/excerpt.mjs'

describe('redactConsoleText', () => {
  it.each([
    ['--params.credentials.password=hunter2 --x', 'hunter2'],
    ['--params.credentials.webServerPassword=s3cr3t', 's3cr3t'],
    ['jdbc postgresql://dbuser:Pa55word@db.local:5432/mstr', 'Pa55word'],
    ['https://admin:topsecret@ci.example.test/job/x', 'topsecret'],
    ['Authorization: Basic YWRtaW46c2VjcmV0', 'YWRtaW46c2VjcmV0'],
  ])('removes the secret in %s', (text, secret) => {
    const out = redactConsoleText(text)
    expect(out).not.toContain(secret)
  })

  it.each([
    ["--params.credentials.password='s3cr et' --x=1", ['s3cr', 'et\''], '--params.credentials.password=[REDACTED] --x=1'],
    ['--params.credentials.webServerPassword="abc" --y', ['abc'], '--params.credentials.webServerPassword=[REDACTED] --y'],
    ['password=a&b next', ['&b'], 'password=[REDACTED] next'],
  ])('removes a quoted or &-containing value in %s', (text, leaks, expected) => {
    const out = redactConsoleText(text)
    leaks.forEach((leak) => expect(out).not.toContain(leak))
    expect(out).toBe(expected)
  })

  it('keeps the user name of a URL credential and marks the password', () => {
    expect(redactConsoleText('postgresql://dbuser:Pa55word@db.local:5432/mstr')).toBe('postgresql://dbuser:[REDACTED]@db.local:5432/mstr')
  })

  it('keeps the Spectre link host (evidence, not a secret)', () => {
    const text = "Screenshot \"x\" doesn't match the baseline. Visit http://10.23.33.4:3000/projects/wdio_ci/runs/4972#test_1 for details."
    expect(redactConsoleText(text)).toBe(text)
  })

  it('leaves ordinary failure text alone', () => {
    const text = "Error: Can't call doubleClick on element with selector \".//div\" because element wasn't found"
    expect(redactConsoleText(text)).toBe(text)
  })
})

describe('capBytes', () => {
  it('keeps short text', () => {
    expect(capBytes('abc', 10)).toBe('abc')
  })

  it('cuts to at most the byte limit without splitting a multi-byte character', () => {
    const text = '✗'.repeat(2000)
    const out = capBytes(text, EXCERPT_MAX_BYTES)
    expect(Buffer.byteLength(out)).toBeLessThanOrEqual(EXCERPT_MAX_BYTES)
    expect(out).not.toContain('�')
  })
})

describe('sliceLines', () => {
  it('returns 1-based inclusive line ranges', () => {
    expect(sliceLines('a\nb\nc\nd', 2, 3)).toBe('b\nc')
  })
})

describe('excerptOfRanges', () => {
  const text = ['a', 'b password=hunter2', 'c', 'd', 'e'].join('\n')

  it('joins the redacted line ranges with a gap marker', () => {
    expect(excerptOfRanges(text, [{ from: 1, to: 2 }, { from: 4, to: 5 }])).toBe('a\nb password=[REDACTED]\n…\nd\ne')
  })

  it('caps the joined text at 4 KB', () => {
    const big = Array.from({ length: 200 }, (_, i) => `line ${i} ${'x'.repeat(40)}`).join('\n')
    expect(Buffer.byteLength(excerptOfRanges(big, [{ from: 1, to: 200 }]))).toBeLessThanOrEqual(EXCERPT_MAX_BYTES)
  })
})

describe('redactSecrets', () => {
  it('replaces every known secret value (4+ characters) wherever it appears', () => {
    expect(redactSecrets('login s3cr et failed; again s3cr et; abc', ['s3cr et', 'abc'])).toBe('login [REDACTED] failed; again [REDACTED]; abc')
  })

  it('replaces the longer of two overlapping secrets first and ignores empty input', () => {
    expect(redactSecrets('pw=hunter22', ['hunter2', 'hunter22'])).toBe('pw=[REDACTED]')
    expect(redactSecrets('', ['hunter2'])).toBe('')
  })
})
