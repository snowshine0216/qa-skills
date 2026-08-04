// Task 4 Step 1 (brief): failing traceability tests using BOTH diagnosis-baseline
// defect shapes. "Nearby coverage is not a reproduction oracle":
//   - BCIN-8337: "checkbox persists after reopen" cannot catch "unchecked checkbox
//     still executes hierarchical sort" (checkboxPersistenceOnly vs
//     outlineToggleAndBehavior against outlineToggleRisk);
//   - BCIN-8171: "mixed object types render metadata" does not guarantee the
//     search -> folder switch transition (mixedTypesOnly against
//     searchFolderSwitchRisk).
// direct = ONE structured scenario carries the risk's precondition(s),
// transition(s), boundary(ies) when specified, a declared coordinate, and a
// typed oracle of the risk's observable kind. An explicit depends_on chain may
// satisfy directness only when it forms one ordered journey; unrelated adjacent
// scenarios cannot combine. partial is visible but does not satisfy P0/P1.
// Risk priority is route-independent: verified WebStation parity, native-editor,
// mobile, or manual evidence can satisfy P0/P1 — but a required manual gate
// without evidence blocks overall completion.
import { describe, it, expect } from 'vitest'
import {
  parseRiskRefsLine,
  extractScenarioTraceability,
  validateRiskTraceability,
} from '../../lib/risk/riskTraceabilityContract.mjs'

// --- BCIN-8337 shape: outline mode x hierarchical checkbox toggle x actual sort behavior
const outlineToggleRisk = Object.freeze({
  id: 'risk_1a2b3c4d',
  display_id: 'RISK-1',
  kind: 'state-transition',
  priority: 'P0',
  source_refs: ['jira_related_issues_BCIN-8337.md#outline-toggle'],
  preconditions: ['grid report open in outline mode'],
  transitions: ['uncheck the hierarchical sort checkbox'],
  boundaries: [],
  oracle: 'rows reorder into hierarchical sort order',
  coordinates: ['Library-Report/authoring'],
  evidence_status: 'available',
})

// Nearby persistence coverage only — no outline precondition, no uncheck
// transition, persistence oracle instead of an ordering oracle.
const checkboxPersistenceOnly = Object.freeze({
  title: 'Sort editor checkbox state persists after reopen',
  priority: 'P0',
  matrix: [{ surface: 'Library-Report', mode: 'authoring' }],
  risk_refs: ['risk_1a2b3c4d'],
  steps: [
    { action: 'Open RPT_HierarchicalSort in the report editor and check the hierarchical sort checkbox', expected: '' },
    { action: 'Save and reopen the sort editor', expected: 'checkbox state persists as checked' },
  ],
})

// The reproduction shape: precondition + transition + ordering oracle on the coordinate.
const outlineToggleAndBehavior = Object.freeze({
  title: 'Unchecked hierarchical checkbox in outline mode still applies hierarchical sort order',
  priority: 'P0',
  matrix: [{ surface: 'Library-Report', mode: 'authoring' }],
  risk_refs: ['risk_1a2b3c4d'],
  steps: [
    { action: 'Open the grid report in outline mode', expected: '' },
    { action: 'Uncheck the hierarchical sort checkbox in the sort editor', expected: '' },
    { action: 'Apply the sort and inspect the grid', expected: 'rows reorder into hierarchical sort order' },
  ],
})

// --- BCIN-8171 shape: search -> folder switch
const searchFolderSwitchRisk = Object.freeze({
  id: 'risk_5e6f7a8b',
  display_id: 'RISK-2',
  kind: 'state-transition',
  priority: 'P1',
  source_refs: ['jira_related_issues_BCIN-8171.md#BCIN-9167'],
  preconditions: ['search results are active in the object browser'],
  transitions: ['switch folder while the search filter is applied'],
  boundaries: ['empty target folder'],
  oracle: 'new folder contents render with no application error',
  coordinates: ['Library-Report/authoring'],
  evidence_status: 'available',
})

const mixedTypesOnly = Object.freeze({
  title: 'Mixed object types render metadata columns in the object browser',
  priority: 'P1',
  matrix: [{ surface: 'Library-Report', mode: 'authoring' }],
  risk_refs: ['risk_5e6f7a8b'],
  steps: [
    { action: 'Open the object browser on a folder containing mixed object types', expected: '' },
    { action: 'Inspect each row of the listing', expected: 'every object type displays its metadata columns' },
  ],
})

const searchThenSwitchDirect = Object.freeze({
  title: 'Switching folder with an active search filter renders the new folder without error',
  priority: 'P1',
  matrix: [{ surface: 'Library-Report', mode: 'authoring' }],
  risk_refs: ['risk_5e6f7a8b'],
  steps: [
    { action: 'Search for RPT in the object browser so search results are active', expected: '' },
    { action: 'Switch folder to FLD_EmptyTarget, an empty target folder, while the search filter is applied', expected: 'new folder contents render with no application error' },
  ],
})

describe('validateRiskTraceability — brief Step 1 defect shapes', () => {
  it('nearby persistence coverage does NOT satisfy the outline-toggle risk', () => {
    expect(validateRiskTraceability(checkboxPersistenceOnly, outlineToggleRisk).ok).toBe(false)
  })

  it('the reproduction shape DOES satisfy the outline-toggle risk', () => {
    expect(validateRiskTraceability(outlineToggleAndBehavior, outlineToggleRisk).ok).toBe(true)
  })

  it('mixed-object-type rendering does NOT satisfy the search->folder-switch risk', () => {
    expect(validateRiskTraceability(mixedTypesOnly, searchFolderSwitchRisk).ok).toBe(false)
  })

  it('classifies the nearby scenarios as partial (visible, not direct) with named missing elements', () => {
    const result = validateRiskTraceability(checkboxPersistenceOnly, outlineToggleRisk)
    expect(result.coverage).toBe('partial')
    expect(result.missing.join(' ')).toMatch(/precondition/)
    expect(result.missing.join(' ')).toMatch(/transition/)
    expect(result.missing.join(' ')).toMatch(/oracle/)
  })

  it('a direct single scenario reports coverage=direct with the scenario title and no missing elements', () => {
    const result = validateRiskTraceability(searchThenSwitchDirect, searchFolderSwitchRisk)
    expect(result.ok).toBe(true)
    expect(result.coverage).toBe('direct')
    expect(result.missing).toEqual([])
    expect(result.scenario_titles).toEqual([searchThenSwitchDirect.title])
  })

  it('no scenarios at all is coverage=none', () => {
    const result = validateRiskTraceability([], searchFolderSwitchRisk)
    expect(result.ok).toBe(false)
    expect(result.coverage).toBe('none')
  })

  it('honors an explicit compound Typed oracle declaration on a scenario step', () => {
    const compoundRisk = {
      ...outlineToggleRisk,
      oracle: 'the saved state and executed delivery both match the selected setting',
      oracle_kind: 'persistence-and-delivery',
    }
    const compoundScenario = {
      ...outlineToggleAndBehavior,
      steps: [
        ...outlineToggleAndBehavior.steps,
        {
          action: 'Typed oracle: persistence-and-delivery',
          expected: 'the saved state and executed delivery both match the selected setting',
        },
      ],
    }

    const result = validateRiskTraceability(compoundScenario, compoundRisk)
    expect(result.ok).toBe(true)
    expect(result.missing).not.toContain('typed oracle (persistence-and-delivery)')
  })
})

// --- depends_on ordered journeys
const searchLeg = Object.freeze({
  title: 'Search results are active in the object browser',
  priority: 'P1',
  matrix: [{ surface: 'Library-Report', mode: 'authoring' }],
  risk_refs: ['risk_5e6f7a8b'],
  steps: [{ action: 'Search for RPT in the object browser', expected: 'search results are active in the object browser' }],
})

const switchLeg = Object.freeze({
  title: 'Switch folder while the search filter is applied',
  priority: 'P1',
  depends_on: 'Search results are active in the object browser',
  matrix: [{ surface: 'Library-Report', mode: 'authoring' }],
  risk_refs: ['risk_5e6f7a8b'],
  steps: [{ action: 'Switch folder to an empty target folder while the search filter is applied', expected: 'new folder contents render with no application error' }],
})

describe('validateRiskTraceability — depends_on chains', () => {
  it('an explicit ordered depends_on journey satisfies directness across scenarios', () => {
    const result = validateRiskTraceability([searchLeg, switchLeg], searchFolderSwitchRisk)
    expect(result.ok).toBe(true)
    expect(result.coverage).toBe('direct')
    expect(result.scenario_titles).toEqual([searchLeg.title, switchLeg.title])
  })

  it('unrelated adjacent scenarios cannot combine into directness', () => {
    const unrelated = { ...switchLeg, depends_on: undefined }
    const result = validateRiskTraceability([searchLeg, unrelated], searchFolderSwitchRisk)
    expect(result.ok).toBe(false)
    expect(result.coverage).toBe('partial')
  })

  it('a chain that does not reference the previous scenario title is not one ordered journey', () => {
    const brokenChain = { ...switchLeg, depends_on: 'Some other scenario entirely' }
    const result = validateRiskTraceability([searchLeg, brokenChain], searchFolderSwitchRisk)
    expect(result.ok).toBe(false)
  })

  // Finding 1: a legitimate 2-leg chain covers the risk AND a third, unrelated
  // scenario also carries the same risk id (legal per the grammar — a risk can
  // be referenced by any number of scenarios). The chain must still be
  // evaluated as a chain — an unrelated third reference must not sink the
  // whole-set test and force an all-singletons read (misleading `partial`).
  const unrelatedThirdReference = Object.freeze({
    title: 'Bulk-select context menu exposes rename for mixed object types',
    priority: 'P1',
    matrix: [{ surface: 'Library-Report', mode: 'authoring' }],
    risk_refs: ['risk_5e6f7a8b'],
    steps: [{ action: 'Select multiple mixed-type objects and open the context menu', expected: 'rename is available for the selection' }],
  })

  it('a 2-leg chain plus an unrelated third scenario tagged with the same risk still reads direct', () => {
    const result = validateRiskTraceability([searchLeg, switchLeg, unrelatedThirdReference], searchFolderSwitchRisk)
    expect(result.ok).toBe(true)
    expect(result.coverage).toBe('direct')
    expect(result.scenario_titles).toEqual([searchLeg.title, switchLeg.title])
  })
})

// --- route independence
describe('validateRiskTraceability — route independence', () => {
  it('verified manual evidence can satisfy a P0 risk', () => {
    const manualVerified = { ...outlineToggleAndBehavior, route: 'manual', evidence_ref: 'manual_evidence_BCIN-8337.md#outline-toggle' }
    const result = validateRiskTraceability(manualVerified, outlineToggleRisk)
    expect(result.ok).toBe(true)
    expect(result.coverage).toBe('direct')
  })

  it('a required manual gate without evidence blocks overall completion and does not satisfy P0/P1', () => {
    const manualUnevidenced = { ...outlineToggleAndBehavior, route: 'manual' }
    const result = validateRiskTraceability(manualUnevidenced, outlineToggleRisk)
    expect(result.ok).toBe(false)
    expect(result.blocks_completion).toBe(true)
    expect(result.reason).toMatch(/manual/i)
  })

  it('workstation_via_webstation satisfies P0/P1 only with confirmed parity evidence', () => {
    const viaWebstation = { ...outlineToggleAndBehavior, route: 'workstation_via_webstation' }
    expect(validateRiskTraceability(viaWebstation, outlineToggleRisk).ok).toBe(false)
    const withParity = validateRiskTraceability(viaWebstation, { ...outlineToggleRisk, parity_evidence_ref: 'capability_matrix_BCIN-8337.md#parity' })
    expect(withParity.ok).toBe(true)
  })

  it('native-editor and mobile routes are verified routes', () => {
    for (const route of ['workstation_native_editor', 'mobile']) {
      const scenario = { ...outlineToggleAndBehavior, route }
      expect(validateRiskTraceability(scenario, outlineToggleRisk).ok, route).toBe(true)
    }
  })
})

// --- metadata-line grammar
describe('Risk refs metadata-line grammar', () => {
  it('parses the brief interface example verbatim', () => {
    expect(parseRiskRefsLine('Risk refs: risk_7e3f2a1c; risk_a81d9b20')).toEqual(['risk_7e3f2a1c', 'risk_a81d9b20'])
  })

  it('returns null for a non risk-refs line and rejects malformed ids', () => {
    expect(parseRiskRefsLine('Applies to: Library-Report/authoring')).toBeNull()
    expect(parseRiskRefsLine('Risk refs: RISK-3')).toEqual([])
  })

  // Minor 7: the anchor must match regardless of case — a lowercase or
  // mixed-case `risk refs:` line must not silently read as "no references".
  it('matches the Risk refs anchor case-insensitively', () => {
    expect(parseRiskRefsLine('risk refs: risk_7e3f2a1c')).toEqual(['risk_7e3f2a1c'])
    expect(parseRiskRefsLine('Risk Refs: risk_7e3f2a1c')).toEqual(['risk_7e3f2a1c'])
  })

  it('extractScenarioTraceability reads explicit fields first and falls back to rawText lines', () => {
    expect(extractScenarioTraceability(outlineToggleAndBehavior).riskRefs).toEqual(['risk_1a2b3c4d'])
    const fromRaw = extractScenarioTraceability({
      title: 'raw scenario',
      rawText: [
        '- <P1> raw scenario',
        '- Applies to: Library-Report/authoring',
        '- Risk refs: risk_7e3f2a1c; risk_a81d9b20',
        '- Depends on: some earlier scenario',
        '- do the thing',
      ].join('\n'),
    })
    expect(fromRaw.riskRefs).toEqual(['risk_7e3f2a1c', 'risk_a81d9b20'])
    expect(fromRaw.dependsOn).toBe('some earlier scenario')
  })
})
