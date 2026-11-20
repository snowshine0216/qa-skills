// Gather-time clearance warnings (SPEC-outcomes "Clarified in F0"): a failing build's console that
// Jenkins discarded (HTTP 404) is a reasoned outcome, not a read failure; attribution stays null.
import { describe, it, expect } from 'vitest'
import { consoleWarnings } from '../../lib/runstate/clearanceGather.mjs'

const raw = (job, number, over = {}) => ({ job, build: { number }, consolePath: null, consoleText: null, consoleError: null, ...over })
const discarded = (job, number) => raw(job, number, { consoleError: `jenkins console ${job}#${number} failed (HTTP 404)`, consoleErrorKind: 'discarded' })
const failed = (job, number, status) => raw(job, number, { consoleError: `jenkins console ${job}#${number} failed (HTTP ${status})`, consoleErrorKind: 'http' })

describe('consoleWarnings', () => {
  it('a failing build Jenkins discarded: commit stays unknown, no attribution (not "not read")', () => {
    expect(consoleWarnings([], [discarded('Reset_WDIO', 54)])).toEqual([
      'clearance: console Reset_WDIO#54 discarded by Jenkins (HTTP 404); commit stays unknown, no attribution',
    ])
  })

  it('any other failure keeps the "not read" warning with the HTTP status', () => {
    expect(consoleWarnings([failed('Menubar', 1040, 503)], [failed('LibraryHomePage_WDIO', 62, 500)])).toEqual([
      'clearance: console Menubar#1040 not read (jenkins console Menubar#1040 failed (HTTP 503))',
      'clearance: console LibraryHomePage_WDIO#62 not read (jenkins console LibraryHomePage_WDIO#62 failed (HTTP 500))',
    ])
  })

  it('consoles that were read give no warning', () => {
    expect(consoleWarnings([raw('Menubar', 1040, { consolePath: 'p', consoleText: 't' })], [])).toEqual([])
  })
})
