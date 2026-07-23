// Task 3 Step 4: pure cross-artifact blocking rules behind postValidatePhase3's
// risk gate. Every source/change/design reference resolves against the run's
// frozen evidence inventory; GitHub change rows need a mapped risk or an
// evidence-backed non-risk disposition; contradictions become blocking
// findings (field precedence — approved Jira AC/design = expected behavior,
// conflicting implementation/observation = risk), never a silent winner;
// platform N/A needs positive evidence; silence yields exactly one P3
// presence smoke per platform family; expansion beyond the candidate
// coordinate universe is rejected.
import { describe, it, expect } from 'vitest'
import {
  platformFamilyOf,
  validateRiskLedgerAlignment,
} from '../../lib/risk/riskLedgerValidation.mjs'

const RISK = Object.freeze({
  id: 'risk_11111111',
  display_id: 'RISK-1',
  kind: 'state-transition',
  priority: 'P0',
  source_refs: ['jira_related_issues_BCIN-8171.md#BCIN-9167'],
  preconditions: ['search results are active'],
  transitions: ['switch folder in popup tree'],
  boundaries: [],
  oracle: 'no application error and new folder contents render',
  coordinates: ['Library-Report/authoring'],
  change_ids: ['PR-1234'],
  evidence_status: 'available',
})

// Finding 4: the artifact content lookup a real gate builds at its I/O edge —
// tests exercise the same pure fragment-containment contract without touching disk.
const ARTIFACT_CONTENTS = {
  'jira_related_issues_BCIN-8171.md': '## Open Defects\n\n### BCIN-9167 — folder switch defect (Open, QA)\n',
  'github_traceability_BCIN-8171.md': '| change_id |\n| --- |\n| PR-1234 |\n',
}

const baseInput = (overrides = {}) => ({
  riskVectors: [RISK],
  idMigrations: [],
  changeDispositions: [],
  contradictions: [],
  coordinateDispositions: [],
  contextArtifactNames: ['jira_related_issues_BCIN-8171.md', 'github_traceability_BCIN-8171.md'],
  artifactContents: ARTIFACT_CONTENTS,
  traceabilityChangeIds: ['PR-1234'],
  supportedCoordinates: ['Library-Report', 'Library-Report/authoring'],
  evidenceNamedCoordinates: [],
  designContractIds: null,
  ...overrides,
})

describe('platformFamilyOf', () => {
  it('takes the first token segment as the platform family', () => {
    expect(platformFamilyOf('Library-Report/authoring')).toBe('Library')
    expect(platformFamilyOf('BIWeb-Report')).toBe('BIWeb')
    expect(platformFamilyOf('Android-Document/consumption')).toBe('Android')
  })
})

describe('validateRiskLedgerAlignment — reference resolution', () => {
  it('passes the aligned base fixture', () => {
    const result = validateRiskLedgerAlignment(baseInput())
    expect(result.failures).toEqual([])
    expect(result.ok).toBe(true)
  })

  it('rejects a source_ref whose file is not in the frozen evidence inventory', () => {
    const result = validateRiskLedgerAlignment(baseInput({
      riskVectors: [{ ...RISK, source_refs: ['confluence_design_BCIN-8171.md#S2'] }],
    }))
    expect(result.failures.join(' ')).toMatch(/source_ref/)
  })

  it('rejects a change_id that does not resolve to a github traceability row', () => {
    const result = validateRiskLedgerAlignment(baseInput({
      riskVectors: [{ ...RISK, change_ids: ['PR-9999'] }],
    }))
    expect(result.failures.join(' ')).toMatch(/PR-9999/)
  })

  it('rejects a cited design contract id when the design artifact is absent, and an unknown one when present', () => {
    const cited = { ...RISK, design_contract_ids: ['CT4'] }
    const absent = validateRiskLedgerAlignment(baseInput({ riskVectors: [cited] }))
    expect(absent.failures.join(' ')).toMatch(/design/i)
    const unknown = validateRiskLedgerAlignment(baseInput({ riskVectors: [cited], designContractIds: ['CT1'] }))
    expect(unknown.failures.join(' ')).toMatch(/CT4/)
    const known = validateRiskLedgerAlignment(baseInput({ riskVectors: [cited], designContractIds: ['CT4'] }))
    expect(known.failures).toEqual([])
  })
})

// Finding 4: resolvesToArtifact previously stripped `#fragment` and checked only the
// file — a source_ref could cite a fragment the artifact never mentions and still pass.
describe('validateRiskLedgerAlignment — source_ref fragment validation', () => {
  it('rejects a source_ref whose fragment token is not present in the resolved artifact content', () => {
    const result = validateRiskLedgerAlignment(baseInput({
      riskVectors: [{ ...RISK, source_refs: ['jira_related_issues_BCIN-8171.md#BCIN-9999'] }],
    }))
    expect(result.failures.join(' ')).toMatch(/fragment/i)
  })

  it('accepts a source_ref whose fragment token is present in the resolved artifact content', () => {
    const result = validateRiskLedgerAlignment(baseInput({
      riskVectors: [{ ...RISK, source_refs: ['jira_related_issues_BCIN-8171.md#BCIN-9167'] }],
    }))
    expect(result.failures).toEqual([])
  })
})

describe('validateRiskLedgerAlignment — github change disposition', () => {
  it('rejects a traceability change row with neither a mapped risk nor a disposition', () => {
    const result = validateRiskLedgerAlignment(baseInput({
      traceabilityChangeIds: ['PR-1234', 'PR-777'],
    }))
    expect(result.failures.join(' ')).toMatch(/PR-777/)
  })

  it('accepts an evidence-backed non-risk disposition for an unmapped change', () => {
    const result = validateRiskLedgerAlignment(baseInput({
      traceabilityChangeIds: ['PR-1234', 'PR-777'],
      changeDispositions: [{ change_id: 'PR-777', disposition: 'no_qa_impact', evidence_refs: ['github_traceability_BCIN-8171.md#PR-777'] }],
    }))
    expect(result.failures).toEqual([])
  })

  it('rejects a non-risk disposition without resolvable evidence', () => {
    const result = validateRiskLedgerAlignment(baseInput({
      traceabilityChangeIds: ['PR-1234', 'PR-777'],
      changeDispositions: [{ change_id: 'PR-777', disposition: 'no_qa_impact', evidence_refs: [] }],
    }))
    expect(result.failures.join(' ')).toMatch(/PR-777/)
  })
})

describe('validateRiskLedgerAlignment — contradictions are blocking, never silently resolved', () => {
  it('rejects a contradiction row that is not mapped to a risk vector', () => {
    const result = validateRiskLedgerAlignment(baseInput({
      contradictions: [{ id: 'contra-1', field: 'expected_behavior', expected_ref: 'jira_related_issues_BCIN-8171.md#AC2', conflicting_ref: 'github_traceability_BCIN-8171.md#PR-1234' }],
    }))
    expect(result.failures.join(' ')).toMatch(/contradiction/i)
  })

  it('accepts a contradiction mapped to an existing risk vector', () => {
    const result = validateRiskLedgerAlignment(baseInput({
      contradictions: [{ id: 'contra-1', field: 'expected_behavior', expected_ref: 'jira_related_issues_BCIN-8171.md#AC2', conflicting_ref: 'github_traceability_BCIN-8171.md#PR-1234', risk_id: 'risk_11111111' }],
    }))
    expect(result.failures).toEqual([])
  })
})

describe('validateRiskLedgerAlignment — coordinate universe and platform scope', () => {
  it('rejects a coordinate outside the candidate universe (unbounded global-platform expansion)', () => {
    const result = validateRiskLedgerAlignment(baseInput({
      riskVectors: [{ ...RISK, coordinates: ['Library-Report/authoring', 'Developer-Report/authoring'] }],
    }))
    expect(result.failures.join(' ')).toMatch(/universe|expansion/i)
  })

  it('accepts an evidence-named coordinate outside the capability-supported set', () => {
    const result = validateRiskLedgerAlignment(baseInput({
      riskVectors: [{ ...RISK, coordinates: ['Library-Report/authoring', 'Developer-Report/authoring'] }],
      evidenceNamedCoordinates: ['Developer-Report/authoring'],
    }))
    expect(result.failures).toEqual([])
  })

  it('rejects a platform/surface N/A without positive evidence', () => {
    const result = validateRiskLedgerAlignment(baseInput({
      supportedCoordinates: ['Library-Report', 'Library-Report/authoring', 'Android-Document'],
      coordinateDispositions: [{ coordinate: 'Android-Document', disposition: 'not_applicable', evidence_refs: [] }],
    }))
    expect(result.failures.join(' ')).toMatch(/positive evidence/i)
  })

  it('accepts an N/A backed by a resolvable evidence ref', () => {
    const result = validateRiskLedgerAlignment(baseInput({
      supportedCoordinates: ['Library-Report', 'Library-Report/authoring', 'Android-Document'],
      coordinateDispositions: [{ coordinate: 'Android-Document', disposition: 'not_applicable', evidence_refs: ['jira_related_issues_BCIN-8171.md#scope'] }],
    }))
    expect(result.failures).toEqual([])
  })

  it('rejects a silent candidate surface with no presence smoke for its platform family', () => {
    const result = validateRiskLedgerAlignment(baseInput({
      supportedCoordinates: ['Library-Report', 'Library-Report/authoring', 'Android-Document'],
    }))
    expect(result.failures.join(' ')).toMatch(/presence smoke/i)
    expect(result.failures.join(' ')).toMatch(/Android/)
  })

  it('accepts exactly one P3 platform presence smoke covering the silent family', () => {
    const smoke = {
      ...RISK,
      id: 'risk_22222222',
      display_id: 'RISK-2',
      kind: 'platform',
      priority: 'P3',
      preconditions: [],
      transitions: ['open the primary behavior on the silent surface'],
      change_ids: [],
      coordinates: ['Android-Document'],
      oracle: 'primary behavior renders with no application error',
    }
    const result = validateRiskLedgerAlignment(baseInput({
      supportedCoordinates: ['Library-Report', 'Library-Report/authoring', 'Android-Document'],
      riskVectors: [RISK, smoke],
      coordinateDispositions: [{ coordinate: 'Android-Document', disposition: 'presence_smoke', risk_id: 'risk_22222222' }],
    }))
    expect(result.failures).toEqual([])
  })

  it('rejects presence smokes multiplied across values/modes within one family', () => {
    const smokeA = { ...RISK, id: 'risk_22222222', display_id: 'RISK-2', kind: 'platform', priority: 'P3', change_ids: [], coordinates: ['Android-Document'] }
    const smokeB = { ...RISK, id: 'risk_33333333', display_id: 'RISK-3', kind: 'platform', priority: 'P3', change_ids: [], coordinates: ['Android-Dashboard'] }
    const result = validateRiskLedgerAlignment(baseInput({
      supportedCoordinates: ['Library-Report', 'Library-Report/authoring', 'Android-Document', 'Android-Dashboard'],
      riskVectors: [RISK, smokeA, smokeB],
      coordinateDispositions: [
        { coordinate: 'Android-Document', disposition: 'presence_smoke', risk_id: 'risk_22222222' },
        { coordinate: 'Android-Dashboard', disposition: 'presence_smoke', risk_id: 'risk_33333333' },
      ],
    }))
    expect(result.failures.join(' ')).toMatch(/multipl/i)
  })

  it('rejects a presence-smoke disposition whose risk is not a P3 platform row', () => {
    const notSmoke = { ...RISK, id: 'risk_22222222', display_id: 'RISK-2', kind: 'platform', priority: 'P1', change_ids: [], coordinates: ['Android-Document'] }
    const result = validateRiskLedgerAlignment(baseInput({
      supportedCoordinates: ['Library-Report', 'Library-Report/authoring', 'Android-Document'],
      riskVectors: [RISK, notSmoke],
      coordinateDispositions: [{ coordinate: 'Android-Document', disposition: 'presence_smoke', risk_id: 'risk_22222222' }],
    }))
    expect(result.failures.join(' ')).toMatch(/P3/)
  })

  // Finding 1: a presence_smoke disposition for a silent family is only satisfiable by a
  // smoke risk that actually touches that family's coordinates — a P3 platform risk whose
  // coordinates sit entirely on a different family (e.g. Library-Report) must not be able to
  // vouch for a silent Android family.
  it('rejects a presence-smoke risk whose coordinates never touch the dispositioned platform family', () => {
    const wrongFamilySmoke = {
      ...RISK,
      id: 'risk_22222222',
      display_id: 'RISK-2',
      kind: 'platform',
      priority: 'P3',
      change_ids: [],
      coordinates: ['Library-Report/authoring'],
    }
    const result = validateRiskLedgerAlignment(baseInput({
      supportedCoordinates: ['Library-Report', 'Library-Report/authoring', 'Android-Document'],
      riskVectors: [RISK, wrongFamilySmoke],
      coordinateDispositions: [{ coordinate: 'Android-Document', disposition: 'presence_smoke', risk_id: 'risk_22222222' }],
    }))
    expect(result.failures.join(' ')).toMatch(/Android/)
    expect(result.failures.join(' ')).toMatch(/family/i)
  })

  it('accepts a presence-smoke risk that carries a coordinate in the dispositioned family', () => {
    const rightFamilySmoke = {
      ...RISK,
      id: 'risk_22222222',
      display_id: 'RISK-2',
      kind: 'platform',
      priority: 'P3',
      change_ids: [],
      coordinates: ['Android-Document'],
    }
    const result = validateRiskLedgerAlignment(baseInput({
      supportedCoordinates: ['Library-Report', 'Library-Report/authoring', 'Android-Document'],
      riskVectors: [RISK, rightFamilySmoke],
      coordinateDispositions: [{ coordinate: 'Android-Document', disposition: 'presence_smoke', risk_id: 'risk_22222222' }],
    }))
    expect(result.failures).toEqual([])
  })
})

describe('validateRiskLedgerAlignment — workstation routes', () => {
  const wsRisk = { ...RISK, id: 'risk_44444444', display_id: 'RISK-4', coordinates: ['Workstation-Report/authoring'] }
  const wsInput = (riskOverrides = {}) => baseInput({
    riskVectors: [{ ...wsRisk, ...riskOverrides }],
    supportedCoordinates: ['Workstation-Report', 'Workstation-Report/authoring'],
  })

  it('requires a workstation_route on any Workstation-coordinate risk', () => {
    const result = validateRiskLedgerAlignment(wsInput())
    expect(result.failures.join(' ')).toMatch(/workstation_route/)
  })

  it('workstation_via_webstation requires confirmed parity evidence', () => {
    const missing = validateRiskLedgerAlignment(wsInput({ workstation_route: 'workstation_via_webstation' }))
    expect(missing.failures.join(' ')).toMatch(/parity/i)
    const backed = validateRiskLedgerAlignment(wsInput({
      workstation_route: 'workstation_via_webstation',
      parity_evidence_ref: 'jira_related_issues_BCIN-8171.md#parity',
    }))
    expect(backed.failures).toEqual([])
  })

  it('workstation_native_editor needs no parity evidence', () => {
    const result = validateRiskLedgerAlignment(wsInput({ workstation_route: 'workstation_native_editor' }))
    expect(result.failures).toEqual([])
  })
})

describe('validateRiskLedgerAlignment — id_migrations shape', () => {
  it('rejects a migration whose to_id is not a current risk id', () => {
    const result = validateRiskLedgerAlignment(baseInput({
      idMigrations: [{ from_id: 'risk_00000009', to_id: 'risk_99999999', reason: 'transition refined' }],
    }))
    expect(result.failures.join(' ')).toMatch(/to_id/)
  })

  it('accepts a well-formed migration into a current id', () => {
    const result = validateRiskLedgerAlignment(baseInput({
      idMigrations: [{ from_id: 'risk_00000009', to_id: 'risk_11111111', reason: 'transition refined' }],
    }))
    expect(result.failures).toEqual([])
  })
})
