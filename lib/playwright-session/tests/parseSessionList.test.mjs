import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { parseSessionList, sessionIsOpen } from '../parseSessionList.mjs'
import { classifyVerifyGone } from '../../../skills/qa-browser-test/scripts/lib/browser-session/laneRecovery.mjs'

const fixture = readFileSync(
  fileURLToPath(new URL('./fixtures/list-open-cda.txt', import.meta.url)),
  'utf8',
)

function browsersList(rows) {
  const body = rows.flatMap(([name, status]) => [`- ${name}:`, `  - status: ${status}`])
  return ['### Browsers', ...body, ''].join('\n')
}

describe('parseSessionList', () => {
  it('parses captured live list: cda-BCVE-10019 is open without a trailing colon', () => {
    const rows = parseSessionList(fixture)
    expect(rows.find((row) => row.name === 'cda-BCVE-10019'))
      .toEqual({ name: 'cda-BCVE-10019', status: 'open' })
    expect(sessionIsOpen(rows, 'cda-BCVE-10019')).toBe(true)
    expect(rows.every((row) => !row.name.endsWith(':'))).toBe(true)
  })

  it('stops before ### Browser servers so attach rows are not sessions', () => {
    const rows = parseSessionList(fixture)
    expect(rows.some((row) => row.name.includes('browser'))).toBe(false)
    expect(rows.some((row) => row.name.includes('"'))).toBe(false)
  })
})

describe('classifyVerifyGone via the list parser', () => {
  it('reports the captured open+colon row as still listed', () => {
    expect(classifyVerifyGone({ session: 'cda-BCVE-10019', listStdout: fixture }))
      .toEqual({ gone: false, reason: 'session_still_listed' })
  })

  it('word-boundary: qa-r-w10 only does not keep qa-r-w1 open', () => {
    const list = browsersList([['qa-r-w10', 'open']])
    expect(sessionIsOpen(parseSessionList(list), 'qa-r-w1')).toBe(false)
    expect(classifyVerifyGone({ session: 'qa-r-w1', listStdout: list })).toEqual({ gone: true })
  })

  it('treats a closed-only row as gone for process cleanup', () => {
    const list = browsersList([['cda-BCVE-10019', 'closed']])
    expect(sessionIsOpen(parseSessionList(list), 'cda-BCVE-10019')).toBe(false)
    expect(classifyVerifyGone({ session: 'cda-BCVE-10019', listStdout: list }))
      .toEqual({ gone: true })
  })

  it('empty / missing stdout is gone', () => {
    expect(parseSessionList('')).toEqual([])
    expect(parseSessionList(undefined)).toEqual([])
    expect(classifyVerifyGone({ session: 'cda-BCVE-10019', listStdout: '' }))
      .toEqual({ gone: true })
    expect(classifyVerifyGone({ session: 'cda-BCVE-10019' }))
      .toEqual({ gone: true })
  })
})
