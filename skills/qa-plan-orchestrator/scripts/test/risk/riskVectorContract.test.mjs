// Task 3 (structured risk-vector contract): pure parse/validate of the
// coverage_ledger_<KEY>.json risk_vectors[] rows. Diagnosis-baseline shape:
// the misses this contract must represent are interaction-shaped
// (precondition -> transition -> observable oracle on one coordinate), so a
// category-only row ("test sorting regression") is INVALID, and P0/P1 rows
// must carry the full shape.
import { describe, it, expect } from 'vitest'
import {
  RISK_VECTOR_KINDS,
  RISK_PRIORITIES,
  WORKSTATION_ROUTES,
  normalizeRiskVector,
  isCategoryOnlyRiskVector,
  validateRiskVector,
  validateRiskVectors,
  parseRiskLedgerJson,
} from '../../lib/risk/riskVectorContract.mjs'

// The exact row shape from the task brief.
const VALID_ROW = Object.freeze({
  id: 'risk_7e3f2a1c',
  display_id: 'RISK-1',
  kind: 'state-transition',
  priority: 'P0',
  source_refs: ['jira_related_issues_BCIN-8171.md#BCIN-9167'],
  preconditions: ['search results are active'],
  transitions: ['switch folder in popup tree'],
  boundaries: ['rapid repeat', 'different folder depth'],
  oracle: 'no application error and new folder contents render',
  coordinates: ['Library-Report/authoring'],
  fixture_capabilities: ['searchable folder tree'],
  change_ids: ['CHG-4'],
  evidence_status: 'available',
})

const row = (overrides = {}) => ({ ...VALID_ROW, ...overrides })

describe('RISK_VECTOR_KINDS', () => {
  it('enumerates exactly the seven required kinds', () => {
    expect([...RISK_VECTOR_KINDS].sort()).toEqual([
      'boundary',
      'negative-visibility',
      'option-membership',
      'persistence',
      'platform',
      'shared-dependency',
      'state-transition',
    ])
  })

  it('every one of the seven kinds is accepted on an otherwise-valid row', () => {
    for (const kind of RISK_VECTOR_KINDS) {
      expect(validateRiskVector(row({ kind })), kind).toEqual([])
    }
  })

  it('rejects an unknown kind', () => {
    expect(validateRiskVector(row({ kind: 'category' })).join(' ')).toMatch(/kind/)
  })
})

describe('validateRiskVector — P0/P1 interaction shape', () => {
  it('accepts the brief example row unchanged', () => {
    expect(validateRiskVector(VALID_ROW)).toEqual([])
  })

  it('rejects a P0 row with no transition', () => {
    const failures = validateRiskVector(row({ transitions: [] }))
    expect(failures.join(' ')).toMatch(/transition/i)
  })

  it('rejects a P1 row with no observable oracle', () => {
    const failures = validateRiskVector(row({ priority: 'P1', oracle: '' }))
    expect(failures.join(' ')).toMatch(/oracle/i)
  })

  it('rejects a P0 row whose oracle is a placeholder, not an observable outcome', () => {
    for (const placeholder of ['—', 'n/a', 'tbd', '   ']) {
      expect(validateRiskVector(row({ oracle: placeholder })).join(' '), JSON.stringify(placeholder)).toMatch(/oracle/i)
    }
  })

  it('rejects a P0 row with no precondition (full precondition->transition->oracle shape required)', () => {
    const failures = validateRiskVector(row({ preconditions: [] }))
    expect(failures.join(' ')).toMatch(/precondition/i)
  })

  it('accepts a P2 row without transitions when it still carries a boundary shape', () => {
    const p2 = row({ priority: 'P2', transitions: [], preconditions: [], kind: 'boundary' })
    expect(validateRiskVector(p2)).toEqual([])
  })
})

describe('validateRiskVector — category-only rows are invalid at any priority', () => {
  const categoryOnly = row({
    priority: 'P2',
    kind: 'boundary',
    preconditions: [],
    transitions: [],
    boundaries: [],
    oracle: 'test sorting regression',
  })

  it('isCategoryOnlyRiskVector flags a row with no preconditions, transitions, or boundaries', () => {
    expect(isCategoryOnlyRiskVector(categoryOnly)).toBe(true)
    expect(isCategoryOnlyRiskVector(VALID_ROW)).toBe(false)
  })

  it('rejects the category-only row even at P2/P3', () => {
    expect(validateRiskVector(categoryOnly).join(' ')).toMatch(/category-only/i)
    expect(validateRiskVector({ ...categoryOnly, priority: 'P3' }).join(' ')).toMatch(/category-only/i)
  })
})

describe('validateRiskVector — field contracts', () => {
  it('rejects a missing/unknown priority', () => {
    expect(RISK_PRIORITIES).toEqual(['P0', 'P1', 'P2', 'P3'])
    expect(validateRiskVector(row({ priority: 'high' })).join(' ')).toMatch(/priority/)
  })

  it('rejects empty source_refs (every risk needs evidence provenance)', () => {
    expect(validateRiskVector(row({ source_refs: [] })).join(' ')).toMatch(/source_refs/)
  })

  it('rejects empty coordinates', () => {
    expect(validateRiskVector(row({ coordinates: [] })).join(' ')).toMatch(/coordinates/)
  })

  it('rejects an unknown evidence_status; accepts the four contract states', () => {
    expect(validateRiskVector(row({ evidence_status: 'ok' })).join(' ')).toMatch(/evidence_status/)
    for (const status of ['available', 'legitimately_empty', 'pre_implementation', 'unavailable']) {
      expect(validateRiskVector(row({ evidence_status: status })), status).toEqual([])
    }
  })

  // Minor cleanup: evidence_status is REQUIRED — the plan's row shape always carries it.
  it('rejects a row with no evidence_status at all', () => {
    const { evidence_status, ...withoutStatus } = row()
    expect(validateRiskVector(withoutStatus).join(' ')).toMatch(/evidence_status/)
  })

  it('rejects a malformed id or display_id when present', () => {
    expect(validateRiskVector(row({ id: 'RISK1' })).join(' ')).toMatch(/id/)
    expect(validateRiskVector(row({ display_id: 'r1' })).join(' ')).toMatch(/display_id/)
  })

  it('validates workstation_route membership when present', () => {
    expect(WORKSTATION_ROUTES).toEqual(['workstation_via_webstation', 'workstation_native_editor'])
    expect(validateRiskVector(row({ workstation_route: 'native' })).join(' ')).toMatch(/workstation_route/)
    expect(validateRiskVector(row({ workstation_route: 'workstation_native_editor' }))).toEqual([])
  })
})

describe('validateRiskVectors — collection rules', () => {
  it('accepts a valid collection', () => {
    const result = validateRiskVectors([VALID_ROW, row({ id: 'risk_00000001', display_id: 'RISK-2', kind: 'persistence' })])
    expect(result.ok).toBe(true)
    expect(result.failures).toEqual([])
  })

  it('rejects duplicate semantic ids (two rows collapsing to the same identity)', () => {
    const result = validateRiskVectors([VALID_ROW, { ...VALID_ROW, display_id: 'RISK-2' }])
    expect(result.ok).toBe(false)
    expect(result.failures.join(' ')).toMatch(/duplicate/i)
  })

  it('rejects duplicate display ordinals', () => {
    const result = validateRiskVectors([VALID_ROW, row({ id: 'risk_00000001', kind: 'persistence' })])
    expect(result.failures.join(' ')).toMatch(/display_id/i)
  })

  it('tolerates a non-array input by failing loudly, not throwing', () => {
    const result = validateRiskVectors('not-an-array')
    expect(result.ok).toBe(false)
  })
})

describe('normalizeRiskVector', () => {
  it('is pure — never mutates its input', () => {
    const input = row()
    const snapshot = JSON.parse(JSON.stringify(input))
    normalizeRiskVector(input)
    expect(input).toEqual(snapshot)
  })

  it('defaults absent list fields to empty arrays and trims strings', () => {
    const normalized = normalizeRiskVector({ kind: ' platform ', priority: 'P3', oracle: ' renders ok ' })
    expect(normalized.kind).toBe('platform')
    expect(normalized.oracle).toBe('renders ok')
    expect(normalized.preconditions).toEqual([])
    expect(normalized.transitions).toEqual([])
    expect(normalized.boundaries).toEqual([])
    expect(normalized.source_refs).toEqual([])
  })
})

describe('parseRiskLedgerJson', () => {
  it('returns null riskVectors for a legacy ledger with no risk machinery', () => {
    const parsed = parseRiskLedgerJson({ feature_id: 'X', candidates: [] })
    expect(parsed.riskVectors).toBeNull()
  })

  it('extracts risk_vectors and companions with array defaults', () => {
    const parsed = parseRiskLedgerJson({
      risk_vectors: [VALID_ROW],
      id_migrations: [{ from_id: 'risk_00000001', to_id: 'risk_7e3f2a1c', reason: 'transition refined' }],
    })
    expect(parsed.riskVectors).toHaveLength(1)
    expect(parsed.idMigrations).toHaveLength(1)
    expect(parsed.changeDispositions).toEqual([])
    expect(parsed.contradictions).toEqual([])
    expect(parsed.coordinateDispositions).toEqual([])
    expect(parsed.coordinateUniverse).toEqual({ supported: [], evidence_named: [] })
  })
})
