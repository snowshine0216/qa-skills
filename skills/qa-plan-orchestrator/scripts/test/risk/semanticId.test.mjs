// Task 3: deterministic semantic IDs for risks (and, via the same helper,
// checks/campaigns/probes in Tasks 6-7). plan-constraints.md: "Use
// deterministic semantic IDs for risks, checks, campaigns, and feedback
// probes; sequential ordinals are display-only." Identity is the normalized
// (kind, source refs, coordinates, transitions, oracle kind) tuple —
// reordered-but-equivalent inputs converge on one ID; a changed transition
// mints a new ID plus an id_migrations[] row.
import { describe, it, expect } from 'vitest'
import {
  semanticIdFor,
  classifyOracleKind,
  riskVectorSemanticId,
  reconcileRiskVectorIds,
} from '../../lib/risk/semanticId.mjs'

const BASE = Object.freeze({
  kind: 'state-transition',
  priority: 'P0',
  source_refs: ['jira_related_issues_BCIN-8171.md#BCIN-9167', 'github_traceability_BCIN-8171.md#PR-9'],
  preconditions: ['search results are active'],
  transitions: ['switch folder in popup tree'],
  boundaries: ['rapid repeat'],
  oracle: 'no application error and new folder contents render',
  coordinates: ['Library-Report/authoring', 'Library-Dashboard/authoring'],
})

describe('semanticIdFor', () => {
  it('produces <prefix>_<8 hex> ids', () => {
    expect(semanticIdFor('risk', { a: 'x' })).toMatch(/^risk_[0-9a-f]{8}$/)
  })

  it('supports the check/campaign/probe prefixes for Tasks 6-7 reuse', () => {
    for (const prefix of ['check', 'campaign', 'probe']) {
      expect(semanticIdFor(prefix, { a: 'x' })).toMatch(new RegExp(`^${prefix}_[0-9a-f]{8}$`))
    }
  })

  it('is deterministic and normalization-insensitive (array order, case, whitespace)', () => {
    const a = semanticIdFor('risk', { refs: ['B ', ' a'], coordinate: 'Library-Report' })
    const b = semanticIdFor('risk', { refs: ['a', 'b'], coordinate: '  library-report ' })
    expect(a).toBe(b)
  })

  it('changes when any identity part changes', () => {
    const a = semanticIdFor('risk', { refs: ['a'] })
    const b = semanticIdFor('risk', { refs: ['a', 'b'] })
    expect(a).not.toBe(b)
  })
})

describe('riskVectorSemanticId', () => {
  it('reordered-but-equivalent inputs produce the same semantic ID', () => {
    const reordered = {
      ...BASE,
      source_refs: [...BASE.source_refs].reverse(),
      coordinates: [...BASE.coordinates].reverse(),
      transitions: [...BASE.transitions],
    }
    expect(riskVectorSemanticId(reordered)).toBe(riskVectorSemanticId(BASE))
  })

  it('ignores display-only and non-identity fields (priority, boundaries, preconditions)', () => {
    const same = riskVectorSemanticId({ ...BASE, priority: 'P2', boundaries: [], preconditions: ['other'], display_id: 'RISK-99' })
    expect(same).toBe(riskVectorSemanticId(BASE))
  })

  it('a changed transition produces a new ID', () => {
    const changed = { ...BASE, transitions: ['switch folder while search results are stale'] }
    expect(riskVectorSemanticId(changed)).not.toBe(riskVectorSemanticId(BASE))
  })

  it('a changed oracle KIND changes the ID, but a same-kind rewording does not', () => {
    const reworded = { ...BASE, oracle: 'no error dialog and folder contents render after the switch' }
    expect(riskVectorSemanticId(reworded)).toBe(riskVectorSemanticId(BASE))
    const differentKind = { ...BASE, oracle: 'sort order is restored on returning to the parent' }
    expect(riskVectorSemanticId(differentKind)).not.toBe(riskVectorSemanticId(BASE))
  })
})

describe('classifyOracleKind', () => {
  it('honors an explicit oracle_kind over text classification', () => {
    expect(classifyOracleKind('anything at all', 'ordering')).toBe('ordering')
  })

  it('classifies deterministically by first-match precedence', () => {
    expect(classifyOracleKind('the entry is absent from the row context menu')).toBe('negative-visibility')
    expect(classifyOracleKind('no application error and new folder contents render')).toBe('error-absence')
    expect(classifyOracleKind('the checkbox state persists across reopen')).toBe('persistence')
    expect(classifyOracleKind('rows keep the applied sort order')).toBe('ordering')
    expect(classifyOracleKind('the panel renders the new folder contents')).toBe('render')
  })

  it('falls back to a stable default for unrecognized text', () => {
    expect(classifyOracleKind('metric total equals 42')).toBe(classifyOracleKind('metric total equals 42'))
  })
})

describe('reconcileRiskVectorIds', () => {
  it('assigns canonical ids and display ordinals to rows without them', () => {
    const { rows, idMigrations } = reconcileRiskVectorIds({ rows: [{ ...BASE, id: undefined, display_id: undefined }] })
    expect(rows[0].id).toBe(riskVectorSemanticId(BASE))
    expect(rows[0].display_id).toBe('RISK-1')
    expect(idMigrations).toEqual([])
  })

  it('keeps a row whose id already matches its canonical id, with no migration', () => {
    const canonical = riskVectorSemanticId(BASE)
    const { rows, idMigrations } = reconcileRiskVectorIds({ rows: [{ ...BASE, id: canonical, display_id: 'RISK-7' }] })
    expect(rows[0].id).toBe(canonical)
    expect(rows[0].display_id).toBe('RISK-7')
    expect(idMigrations).toEqual([])
  })

  it('a changed transition under a stale id produces the new ID plus an id_migrations row', () => {
    const staleId = riskVectorSemanticId(BASE)
    const refined = { ...BASE, id: staleId, transitions: ['switch folder while search results are stale'] }
    const { rows, idMigrations } = reconcileRiskVectorIds({ rows: [refined] })
    const newId = riskVectorSemanticId(refined)
    expect(newId).not.toBe(staleId)
    expect(rows[0].id).toBe(newId)
    expect(idMigrations).toEqual([
      expect.objectContaining({ from_id: staleId, to_id: newId }),
    ])
    expect(idMigrations[0].reason).toBeTruthy()
  })

  it('does not fabricate a migration for a malformed agent-written id', () => {
    const { rows, idMigrations } = reconcileRiskVectorIds({ rows: [{ ...BASE, id: 'RISK-1' }] })
    expect(rows[0].id).toBe(riskVectorSemanticId(BASE))
    expect(idMigrations).toEqual([])
  })

  it('is pure — input rows are not mutated', () => {
    const input = [{ ...BASE, id: 'risk_00000000' }]
    const snapshot = JSON.parse(JSON.stringify(input))
    reconcileRiskVectorIds({ rows: input })
    expect(input).toEqual(snapshot)
  })

  // Finding 2: a fallback `RISK-${index+1}` ordinal must not collide with an
  // agent-written ordinal on another row. [{display_id:'RISK-2'}, {no display_id}]
  // previously minted RISK-2 twice (index 1 -> RISK-2) — ordinals are display-only,
  // so the fallback must renumber around whatever the agent already wrote.
  it('renumbers a fallback ordinal around an agent-written ordinal to avoid a collision', () => {
    const { rows } = reconcileRiskVectorIds({
      rows: [
        { ...BASE, id: undefined, display_id: 'RISK-2' },
        { ...BASE, id: undefined, display_id: undefined, transitions: ['a distinct second transition'] },
      ],
    })
    expect(rows[0].display_id).toBe('RISK-2')
    expect(rows[1].display_id).not.toBe('RISK-2')
    expect(new Set(rows.map((r) => r.display_id)).size).toBe(rows.length)
  })
})
