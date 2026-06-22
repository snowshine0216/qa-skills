import { describe, test, expect } from 'vitest'
import { buildIntakeBody } from '../src/intake.mjs'

const template = {
  interactions: [],
  errors: [],
  networkErrors: [
    { timestamp: 1, url: '/x', method: 'GET', status: 500, statusText: 'err', pluginId: 'detection' },
  ],
  metadata: { url: 'https://host/app', userAgent: 'orig', userId: 'U1' },
}

describe('buildIntakeBody', () => {
  test('stamps every networkError timestamp with nowMs', () => {
    const body = buildIntakeBody(template, { iteration: 7, nowMs: 999 })
    expect(body.networkErrors[0].timestamp).toBe(999)
  })

  test('injects a per-iteration nonce so cases are distinct', () => {
    const a = buildIntakeBody(template, { iteration: 1, nowMs: 5 })
    const b = buildIntakeBody(template, { iteration: 2, nowMs: 5 })
    expect(a.metadata.userAgent).not.toBe(b.metadata.userAgent)
    expect(a.metadata.userAgent).toContain('1')
    expect(b.metadata.userAgent).toContain('2')
  })

  test('does not mutate the template (deep)', () => {
    const before = JSON.stringify(template)
    buildIntakeBody(template, { iteration: 99, nowMs: 123 })
    expect(JSON.stringify(template)).toBe(before)
  })

  test('preserves the structural shape (keys + non-varied fields)', () => {
    const body = buildIntakeBody(template, { iteration: 1, nowMs: 5 })
    expect(Object.keys(body).sort()).toEqual(['errors', 'interactions', 'metadata', 'networkErrors'])
    expect(body.networkErrors[0].url).toBe('/x')
    expect(body.metadata.userId).toBe('U1')
  })
})
