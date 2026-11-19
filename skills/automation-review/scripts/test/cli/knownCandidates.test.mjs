import { describe, it, expect } from 'vitest'
import { entryCaseKeys, runFoldersNewestFirst } from '../../lib/cli/knownCandidates.mjs'

describe('runFoldersNewestFirst', () => {
  it('orders run folders by date then suffix, newest first, and ignores other names', () => {
    expect(runFoldersNewestFirst(['2026-11-18-2', '2026-11-17', '2026-11-18-10', '2026-11-18', '.lock', 'notes', '2026-11-18-x']))
      .toEqual(['2026-11-18-10', '2026-11-18-2', '2026-11-18', '2026-11-17'])
  })
})

describe('entryCaseKeys', () => {
  it('uses caseKeys, or job + tcIds under the wdio-jenkins adapter', () => {
    expect(entryCaseKeys({ caseKeys: ['wdio-jenkins:J:TC1_01'] })).toEqual(['wdio-jenkins:J:TC1_01'])
    expect(entryCaseKeys({ job: 'J', tcIds: ['TC1_01', 'TC1_02'] })).toEqual(['wdio-jenkins:J:TC1_01', 'wdio-jenkins:J:TC1_02'])
  })
})
