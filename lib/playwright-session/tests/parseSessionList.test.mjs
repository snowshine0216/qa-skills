import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { parseSessionList, sessionIsOpen } from '../parseSessionList.mjs'

const fixture = readFileSync(
  fileURLToPath(new URL('./fixtures/list-open-cda.txt', import.meta.url)),
  'utf8',
)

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
