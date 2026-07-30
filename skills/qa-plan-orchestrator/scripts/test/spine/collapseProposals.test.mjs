import { describe, expect, it } from 'vitest'
import {
  COLLAPSE_PLATFORMS,
  collectCollapseProposals,
  namedSurfaces,
  proposalKey,
} from '../../lib/spine/collapseProposals.mjs'

const dim = (id, values) => ({ id, values })

const collapsed = (value, into, extra = {}) => ({
  value, role: 'collapsed', collapsed_into: into, covered_by_class: 'cls',
  equivalence_status: 'verified', evidence_ids: ['CT10'], reason: 'shared path', ...extra,
})

const representative = (value, extra = {}) => ({
  value, role: 'representative', class_id: 'cls', equivalence_status: 'verified', ...extra,
})

describe('proposalKey', () => {
  it('is <dimension>:<class>, the form --confirm-collapse takes', () => {
    expect(proposalKey('subscription-localization-strings', 'localization-string'))
      .toBe('subscription-localization-strings:localization-string')
  })
})

describe('collectCollapseProposals', () => {
  it('returns nothing for a spine that proposes no collapse', () => {
    expect(collectCollapseProposals({ dimensions: [dim('d', [representative('A')])] })).toEqual([])
  })

  it('tolerates a missing/!malformed spine rather than throwing at a gate', () => {
    for (const bad of [null, undefined, {}, { dimensions: null }, { dimensions: [null] }]) {
      expect(collectCollapseProposals(bad)).toEqual([])
    }
  })

  it('ignores legacy string values and role-less objects', () => {
    const spine = { dimensions: [dim('d', ['Legacy', { value: 'NoRole' }])] }
    expect(collectCollapseProposals(spine)).toEqual([])
  })

  it('groups every collapsed member of one class into ONE proposal', () => {
    // A collapse is a class-level decision — all members fold into one
    // representative — so an operator answers it once, not once per member.
    const spine = { dimensions: [dim('delivery', [
      representative('FTP'),
      collapsed('File', 'FTP'),
      collapsed('Printer', 'FTP'),
    ])] }
    const [proposal] = collectCollapseProposals(spine)
    expect(collectCollapseProposals(spine)).toHaveLength(1)
    expect(proposal.key).toBe('delivery:cls')
    expect(proposal.representative).toBe('FTP')
    expect(proposal.members.map((m) => m.value)).toEqual(['File', 'Printer'])
  })

  it('separates classes within one dimension, and dimensions from each other', () => {
    const spine = { dimensions: [
      dim('d1', [collapsed('a', 'A'), collapsed('b', 'B', { covered_by_class: 'other' })]),
      dim('d2', [collapsed('c', 'C')]),
    ] }
    expect(collectCollapseProposals(spine).map((p) => p.key)).toEqual(['d1:cls', 'd1:other', 'd2:cls'])
  })

  it('carries each member evidence, reason and equivalence status through', () => {
    const spine = { dimensions: [dim('d', [
      collapsed('File', 'FTP', { evidence_ids: ['CT10', 'PR-1'], reason: 'same branch', equivalence_status: 'unverified' }),
    ])] }
    const [{ members: [member] }] = collectCollapseProposals(spine)
    expect(member).toMatchObject({
      value: 'File', reason: 'same branch', evidenceIds: ['CT10', 'PR-1'], equivalenceStatus: 'unverified',
    })
  })

  it('falls back to class_id when a collapsed value carries no covered_by_class', () => {
    const spine = { dimensions: [dim('d', [collapsed('x', 'X', { covered_by_class: null, class_id: 'fallback' })])] }
    expect(collectCollapseProposals(spine)[0].key).toBe('d:fallback')
  })
})

describe('namedSurfaces — the cross-surface predicate', () => {
  it('knows the platforms the surface-coordinate registry declares', () => {
    for (const platform of ['Library', 'BIWeb', 'Workstation', 'Developer', 'iOS', 'Android']) {
      expect(COLLAPSE_PLATFORMS).toContain(platform)
    }
  })

  it('does not confuse Workstation with Webstation', () => {
    // Both end in "station"; a substring match would fold the desktop authoring
    // client into the classic web client and silently lose the parity signal.
    expect(namedSurfaces("Workstation type-column 'Snapshot'")).toEqual(['Workstation'])
    expect(namedSurfaces('WebStation report view')).toEqual(['BIWeb'])
    expect(namedSurfaces('BI-Web report view')).toEqual(['BIWeb'])
  })

  it('is case-insensitive and matches whole words only', () => {
    expect(namedSurfaces('android dossier string')).toEqual(['Android'])
    expect(namedSurfaces('LibraryOfCongress metadata')).toEqual([])
  })

  it('returns each platform once, in registry order', () => {
    expect(namedSurfaces('iOS and Library and Android and Library')).toEqual(['Library', 'iOS', 'Android'])
  })
})

describe('the parity flag', () => {
  it('is true when the collapse crosses two or more surfaces', () => {
    // The real BCIN-8194 dispute: one localization class spanning four clients.
    const spine = { dimensions: [dim('subscription-localization-strings', [
      representative("Library type-dropdown 'Snapshot' (msg 5543)"),
      collapsed("iOS 'Email Notification' (key EMAIL_NOTIFICATION)", "Library type-dropdown 'Snapshot' (msg 5543)"),
      collapsed("Workstation type-column 'Snapshot' (msg 1193)", "Library type-dropdown 'Snapshot' (msg 5543)"),
    ])] }
    const [proposal] = collectCollapseProposals(spine)
    expect(proposal.parity).toBe(true)
    expect(proposal.surfaces).toEqual(['Library', 'Workstation', 'iOS'])
  })

  it('is false when every side names the same surface, or none', () => {
    const sameSurface = { dimensions: [dim('d', [
      representative('Library-Report grid'), collapsed('Library-Dashboard grid', 'Library-Report grid'),
    ])] }
    expect(collectCollapseProposals(sameSurface)[0].parity).toBe(false)

    const noSurface = { dimensions: [dim('d', [representative('FTP'), collapsed('File', 'FTP')])] }
    expect(collectCollapseProposals(noSurface)[0].parity).toBe(false)
  })

  it('reads the representative too, not only the collapsed members', () => {
    // The representative is one side of the claim. Ignoring it would call a
    // Library -> Workstation collapse single-surface whenever every collapsed
    // member happened to share a platform.
    const spine = { dimensions: [dim('d', [
      representative('Workstation editor'), collapsed('Library editor', 'Workstation editor'),
    ])] }
    expect(collectCollapseProposals(spine)[0].parity).toBe(true)
  })

  it('reads the dimension id as well — a surface named only there still counts', () => {
    const spine = { dimensions: [dim('library-vs-workstation-gap', [
      representative('A'), collapsed('B', 'A'),
    ])] }
    expect(collectCollapseProposals(spine)[0].parity).toBe(true)
  })
})
