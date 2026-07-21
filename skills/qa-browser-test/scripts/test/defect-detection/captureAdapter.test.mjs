// skills/qa-browser-test/scripts/test/captureAdapter.test.mjs
import { describe, it, expect } from 'vitest'
import { parseStructuredCapture, normalizeCapture } from '../../lib/defect-detection/captureAdapter.mjs'

describe('parseStructuredCapture', () => {
  it('parses a double-encoded JSON string (playwright-cli --raw run-code output)', () => {
    const doubleEncoded = JSON.stringify(JSON.stringify({ consoleEvents: [], networkEvents: [] }))
    const parsed = parseStructuredCapture(doubleEncoded)
    expect(parsed).toEqual({ consoleEvents: [], networkEvents: [] })
  })

  it('parses a single-encoded object passed straight through', () => {
    const obj = { consoleEvents: [], networkEvents: [] }
    expect(parseStructuredCapture(JSON.stringify(obj))).toEqual(obj)
  })

  it('throws a contextual error on non-JSON', () => {
    expect(() => parseStructuredCapture('not json {')).toThrow(/parseStructuredCapture/)
  })
})

describe('normalizeCapture — per-event mapping', () => {
  it('maps a pageerror to a console error with empty url and null status', () => {
    const cap = { consoleEvents: [{ kind: 'pageerror', type: 'error', text: 'Error: boom', name: 'Error' }], networkEvents: [] }
    const [sig] = normalizeCapture(cap)
    expect(sig).toMatchObject({ channel: 'console', level: 'error', url: '', status: null, message: 'Error: boom' })
    expect(sig.ts).toBe(0)
  })

  it('maps a console error/warning to its type as level, location url, null status', () => {
    const cap = {
      consoleEvents: [
        { kind: 'console', type: 'error', text: 'js err', url: 'http://h/', lineNumber: 4 },
        { kind: 'console', type: 'warning', text: 'deprecation', url: 'http://h/', lineNumber: 6 },
      ],
      networkEvents: [],
    }
    const out = normalizeCapture(cap)
    expect(out[0]).toMatchObject({ channel: 'console', level: 'error', url: 'http://h/', status: null, message: 'js err' })
    expect(out[1]).toMatchObject({ channel: 'console', level: 'warning', url: 'http://h/', status: null, message: 'deprecation' })
  })

  it('maps network requestfinished status>=400 to a network error signal with numeric status', () => {
    const cap = { consoleEvents: [], networkEvents: [{ kind: 'requestfinished', method: 'GET', url: 'http://h/api/missing', status: 404, statusText: 'Not Found' }] }
    const [sig] = normalizeCapture(cap)
    expect(sig).toMatchObject({ channel: 'network', level: 'error', url: 'http://h/api/missing', status: 404 })
  })

  it('does NOT emit a signal for a successful (status<400) network request', () => {
    const cap = { consoleEvents: [], networkEvents: [{ kind: 'requestfinished', method: 'GET', url: 'http://h/', status: 200, statusText: 'OK' }] }
    expect(normalizeCapture(cap)).toEqual([])
  })

  it('maps requestfailed (connection refused) to status:null (never 0), level error, failure message', () => {
    const cap = { consoleEvents: [], networkEvents: [{ kind: 'requestfailed', method: 'GET', url: 'http://h:1/dead', status: null, failure: 'net::ERR_UNSAFE_PORT' }] }
    const [sig] = normalizeCapture(cap)
    expect(sig).toMatchObject({ channel: 'network', level: 'error', url: 'http://h:1/dead', status: null, message: 'net::ERR_UNSAFE_PORT' })
    expect(sig.status).not.toBe(0)
  })

  it('stamps ts from capture order across both channels (console first, then network)', () => {
    const cap = {
      consoleEvents: [{ kind: 'console', type: 'error', text: 'a', url: 'http://h/', lineNumber: 1 }],
      networkEvents: [{ kind: 'requestfinished', method: 'GET', url: 'http://h/api', status: 500, statusText: 'x' }],
    }
    const out = normalizeCapture(cap)
    expect(out.map((s) => s.ts)).toEqual([0, 1])
  })
})

import { decideCaptureCapability } from '../../lib/defect-detection/captureAdapter.mjs'

describe('decideCaptureCapability', () => {
  it('enables C3 when both console and network channels are available', () => {
    const out = decideCaptureCapability({ cliVersion: '1.52.0', channels: { console: true, network: true } })
    expect(out).toEqual({ c3Enabled: true, cliVersion: '1.52.0', channels: { console: true, network: true }, reason: null })
  })

  it('disables C3 and reports when a channel is missing (never silent)', () => {
    const out = decideCaptureCapability({ cliVersion: '1.40.0', channels: { console: true, network: false } })
    expect(out.c3Enabled).toBe(false)
    expect(out.reason).toMatch(/network/)
  })

  it('disables C3 when the cli version is unknown', () => {
    const out = decideCaptureCapability({ cliVersion: null, channels: { console: true, network: true } })
    expect(out.c3Enabled).toBe(false)
    expect(out.reason).toMatch(/version/)
  })
})

describe('normalizeCapture — Amendment A (drop console resource-error echoes)', () => {
  it('drops a console "Failed to load resource ..." echo so the network signal is authoritative', () => {
    const cap = {
      consoleEvents: [
        { kind: 'console', type: 'error', text: 'Failed to load resource: the server responded with a status of 404 (Not Found)', url: 'http://h/api/missing', lineNumber: 0 },
      ],
      networkEvents: [
        { kind: 'requestfinished', method: 'GET', url: 'http://h/api/missing', status: 404, statusText: 'Not Found' },
      ],
    }
    const out = normalizeCapture(cap)
    expect(out).toHaveLength(1)
    expect(out[0]).toMatchObject({ channel: 'network', status: 404, url: 'http://h/api/missing' })
  })

  it('keeps a user-authored console echo (not a "Failed to load resource" line) as distinct', () => {
    const cap = {
      consoleEvents: [
        { kind: 'console', type: 'error', text: 'request failed: /api/missing returned 404', url: 'http://h/', lineNumber: 8 },
      ],
      networkEvents: [
        { kind: 'requestfinished', method: 'GET', url: 'http://h/api/missing', status: 404, statusText: 'Not Found' },
      ],
    }
    const out = normalizeCapture(cap)
    expect(out).toHaveLength(2)
    expect(out.some((s) => s.channel === 'console' && s.message.includes('request failed'))).toBe(true)
  })

  it('drops a "Failed to load resource: net::..." refused echo too', () => {
    const cap = {
      consoleEvents: [
        { kind: 'console', type: 'error', text: 'Failed to load resource: net::ERR_UNSAFE_PORT', url: 'http://h:1/dead', lineNumber: 0 },
      ],
      networkEvents: [
        { kind: 'requestfailed', method: 'GET', url: 'http://h:1/dead', status: null, failure: 'net::ERR_UNSAFE_PORT' },
      ],
    }
    const out = normalizeCapture(cap)
    expect(out).toHaveLength(1)
    expect(out[0].channel).toBe('network')
  })

  it('does NOT emit a signal for non-error console events (log/info/debug)', () => {
    const cap = {
      consoleEvents: [
        { kind: 'console', type: 'log', text: 'just a log line', url: 'http://h/', lineNumber: 2 },
        { kind: 'console', type: 'info', text: 'informational', url: 'http://h/', lineNumber: 3 },
        { kind: 'console', type: 'debug', text: 'debug noise', url: 'http://h/', lineNumber: 4 },
      ],
      networkEvents: [],
    }
    expect(normalizeCapture(cap)).toEqual([])
  })

  it('keeps error/warning console + pageerror but drops interleaved logs (level never misclassified)', () => {
    const cap = {
      consoleEvents: [
        { kind: 'console', type: 'log', text: 'noise', url: 'http://h/', lineNumber: 1 },
        { kind: 'console', type: 'error', text: 'real error', url: 'http://h/', lineNumber: 2 },
        { kind: 'console', type: 'info', text: 'more noise', url: 'http://h/', lineNumber: 3 },
        { kind: 'pageerror', type: 'error', text: 'Error: boom', name: 'Error' },
      ],
      networkEvents: [],
    }
    const out = normalizeCapture(cap)
    expect(out).toHaveLength(2)
    expect(out.every((s) => s.level === 'error')).toBe(true)
    expect(out.map((s) => s.message)).toEqual(['real error', 'Error: boom'])
  })
})
