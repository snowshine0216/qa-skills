import { describe, it, expect } from 'vitest'
import { redactEvidence } from '../redaction.mjs'

describe('redactEvidence password keys', () => {
  it('redacts a lower-case password key (existing behavior)', () => {
    expect(redactEvidence('--params.credentials.password=s3cr3tX'))
      .toBe('--params.credentials.password=[REDACTED]')
  })

  it('redacts a camel-case password key such as webServerPassword', () => {
    expect(redactEvidence('--params.credentials.webServerPassword=s3cr3tX'))
      .toBe('--params.credentials.webServerPassword=[REDACTED]')
  })

  it('redacts camel-case passwd / pwd keys', () => {
    expect(redactEvidence('dbPasswd=s3cr3tX adminPwd=s3cr3tY'))
      .toBe('dbPasswd=[REDACTED] adminPwd=[REDACTED]')
  })

  it('still redacts a bare pass= query param', () => {
    expect(redactEvidence('/login?user=a&pass=s3cr3tX&x=1'))
      .toBe('/login?user=a&pass=[REDACTED]&x=1')
  })

  it('leaves keys that merely end in "pass" alone', () => {
    expect(redactEvidence('bypass=true')).toBe('bypass=true')
  })
})

describe('redactEvidence URL credentials', () => {
  it('redacts the password in scheme://user:pw@host userinfo', () => {
    expect(redactEvidence('dbUrl=postgresql://u:s3cr3tX@db:5432/x'))
      .toBe('dbUrl=postgresql://u:[REDACTED]@db:5432/x')
  })

  it('redacts a userinfo password with an empty username (redis://:pw@host)', () => {
    expect(redactEvidence('redis://:s3cr3tX@cache:6379/0'))
      .toBe('redis://:[REDACTED]@cache:6379/0')
  })

  it('leaves an @ in the query string of a URL with a port alone', () => {
    expect(redactEvidence('http://host:8080?email=a@b.com'))
      .toBe('http://host:8080?email=a@b.com')
  })

  it('leaves a URL with a port but no userinfo alone', () => {
    expect(redactEvidence('see https://example.com:8443/path?a=b'))
      .toBe('see https://example.com:8443/path?a=b')
  })
})

describe('redactEvidence cost', () => {
  it('stays linear on long dotted runs with no secret', () => {
    const text = 'a.'.repeat(100000)
    const started = performance.now()
    expect(redactEvidence(text)).toBe(text)
    expect(performance.now() - started).toBeLessThan(250)
  })
})
