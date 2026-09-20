import { describe, expect, it } from 'vitest'
import { buildSourceObligationPacket } from '../../lib/spineEvidence/sourcePacket.mjs'

describe('shared source obligation packet builder', () => {
  it('builds one canonical manifest and ledger identity for live and replay callers', () => {
    const candidates = [{ source_family: 'jira', sources: [{ source_id: 's1', path: 'context/jira_issue_X.md', sha256: 'abc' }], obligations: [{ obligation_id: 'o1' }] }]
    const first = buildSourceObligationPacket('X', candidates)
    const second = buildSourceObligationPacket('X', structuredClone(candidates))
    expect(first).toEqual(second)
    expect(first.ledger.source_manifest_sha256).toMatch(/^[a-f0-9]{64}$/)
  })
})
