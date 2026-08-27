import { describe, expect, it } from 'vitest'
import { applyAllowlist } from '../../lib/defect-detection/errorChannel.mjs'
import { C3_LIFETIME_ALLOWLIST } from '../../lib/defect-detection/lifetimeAllowlist.mjs'

const signal = ({ url = '', message = 'Not Found' } = {}) => ({
  channel: 'network', level: 'error', url, message, status: 404, ts: 1,
})

const rules = [
  { urlPattern: 'mstr-vi-react-10' },
  { messagePattern: 'mstr-vi-react-10[78]' },
  { urlPattern: '?type=55' },
  { urlPattern: 'gstatic.com' },
  { urlPattern: 'huaban.com' },
  { urlPattern: 'chinacloudapi.cn' },
  { urlPattern: 'i.pinimg.com' },
  { urlPattern: 'telemetry' },
  { urlPattern: '/api/auth/identityToken' },
  { urlPattern: '/api/folders/preDefined' },
  { urlPattern: 'ptm.gif' },
  { urlPattern: '/api/documents/', messagePattern: 'ERR_ABORTED' },
]

describe('C3_LIFETIME_ALLOWLIST', () => {
  it('defines the exact ordered, immutable lifetime policy', () => {
    expect(C3_LIFETIME_ALLOWLIST).toEqual(rules)
    expect(Object.isFrozen(C3_LIFETIME_ALLOWLIST)).toBe(true)
    expect(C3_LIFETIME_ALLOWLIST.every(Object.isFrozen)).toBe(true)
  })

  it('suppresses one representative signal for every policy rule while keeping partial document matches visible', () => {
    const suppressed = [
      signal({ url: 'https://env/static/mstr-vi-react-105.js' }),
      signal({ message: 'chunk mstr-vi-react-107 failed' }),
      signal({ url: 'https://env/api/report?type=55' }),
      signal({ url: 'https://fonts.gstatic.com/font.woff2' }),
      signal({ url: 'https://huaban.com/pin/1' }),
      signal({ url: 'https://example.chinacloudapi.cn/resource' }),
      signal({ url: 'https://i.pinimg.com/originals/a.png' }),
      signal({ url: 'https://env/telemetry/events' }),
      signal({ url: 'https://env/api/auth/identityToken' }),
      signal({ url: 'https://env/api/folders/preDefined' }),
      signal({ url: 'https://env/ptm.gif' }),
      signal({ url: 'https://env/api/documents/1', message: 'net::ERR_ABORTED 499' }),
    ]
    const keepVisible = [
      signal({ url: 'https://env/api/documents/1', message: 'HTTP 500' }),
      signal({ url: 'https://env/api/other', message: 'net::ERR_ABORTED 499' }),
    ]

    const result = applyAllowlist([...suppressed, ...keepVisible], C3_LIFETIME_ALLOWLIST)

    expect(result.suppressed.map(({ rule }) => rule)).toEqual(rules)
    expect(result.kept).toEqual(keepVisible)
  })
})
