// Task 1 (checklist 2, fix A4) — TDD red-first coverage for componentReadiness.mjs:
// the validation matrix (each rejected field, one at a time), the derivation truth
// table (incl. empty/single-component cases), componentReady over
// ready/failed/absent/unvalidated component records, and advisory classification
// against REAL entries copied from skills/qa-browser-test/scripts/test/fixtures/
// subObjectV1/legacy.json (the "86-vs-10000 rows" / ASCII-col-id stale-evidence
// problem class documented at strategy-test/domain-skills/library/report-authoring.md:59).
import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { dirname, join } from 'node:path'
import {
  validateComponentRecord,
  deriveObjectStatus,
  componentReady,
  classifyAdvisoryClaims,
  hasFailedComponent,
  readyComponentIds,
} from '../../lib/object-provisioning/componentReadiness.mjs'

const HERE = dirname(fileURLToPath(import.meta.url))
const legacyFixture = () =>
  JSON.parse(readFileSync(join(HERE, '..', 'fixtures', 'subObjectV1', 'legacy.json'), 'utf8'))

function findEntry(name) {
  return legacyFixture().strategy_objects.find((o) => o.name === name)
}

// A minimally valid record, overridden per-test to probe one rejected field at a time.
function validRecord(overrides = {}) {
  return {
    component_id: 'grid',
    verified_field: 'row_count',
    observed_value: 10000,
    verified_at: '2026-05-28T01:18:00Z',
    status: 'ready',
    evidence_ref: 'objects/foo/screenshots/001-grid.png',
    ...overrides,
  }
}

describe('validateComponentRecord — happy path', () => {
  it('accepts a fully-formed ready record', () => {
    expect(validateComponentRecord(validRecord())).toEqual({ ok: true })
  })

  it('accepts a failed record with evidence_ref but no observed_value requirement', () => {
    const record = validRecord({ status: 'failed', observed_value: undefined })
    expect(validateComponentRecord(record)).toEqual({ ok: true })
  })

  it('accepts an unverified record with no evidence_ref', () => {
    const record = validRecord({ status: 'unverified', evidence_ref: undefined, observed_value: undefined })
    expect(validateComponentRecord(record)).toEqual({ ok: true })
  })

  it('accepts observed_value: null as PRESENT for status ready', () => {
    expect(validateComponentRecord(validRecord({ observed_value: null })).ok).toBe(true)
  })
})

describe('validateComponentRecord — rejection matrix (one field at a time)', () => {
  it('rejects missing component_id', () => {
    const { component_id, ...rest } = validRecord()
    const result = validateComponentRecord(rest)
    expect(result.ok).toBe(false)
    expect(result.errors).toContainEqual(expect.objectContaining({ field: 'component_id', code: 'MISSING_OR_BLANK' }))
  })

  it('rejects blank component_id', () => {
    const result = validateComponentRecord(validRecord({ component_id: '   ' }))
    expect(result.ok).toBe(false)
    expect(result.errors).toContainEqual(expect.objectContaining({ field: 'component_id', code: 'MISSING_OR_BLANK' }))
  })

  it('rejects missing verified_field', () => {
    const { verified_field, ...rest } = validRecord()
    const result = validateComponentRecord(rest)
    expect(result.errors).toContainEqual(expect.objectContaining({ field: 'verified_field', code: 'MISSING_OR_BLANK' }))
  })

  it('rejects blank verified_field', () => {
    const result = validateComponentRecord(validRecord({ verified_field: '' }))
    expect(result.errors).toContainEqual(expect.objectContaining({ field: 'verified_field', code: 'MISSING_OR_BLANK' }))
  })

  it('rejects missing evidence_ref when status is ready', () => {
    const { evidence_ref, ...rest } = validRecord()
    const result = validateComponentRecord(rest)
    expect(result.errors).toContainEqual(expect.objectContaining({ field: 'evidence_ref', code: 'MISSING_OR_BLANK' }))
  })

  it('rejects blank evidence_ref when status is failed', () => {
    const result = validateComponentRecord(validRecord({ status: 'failed', evidence_ref: '' }))
    expect(result.errors).toContainEqual(expect.objectContaining({ field: 'evidence_ref', code: 'MISSING_OR_BLANK' }))
  })

  it('rejects unknown status', () => {
    const result = validateComponentRecord(validRecord({ status: 'bogus' }))
    expect(result.errors).toContainEqual(expect.objectContaining({ field: 'status', code: 'UNKNOWN_STATUS' }))
  })

  it('rejects missing status', () => {
    const { status, ...rest } = validRecord()
    const result = validateComponentRecord(rest)
    expect(result.errors).toContainEqual(expect.objectContaining({ field: 'status', code: 'UNKNOWN_STATUS' }))
  })

  it('rejects observed_value undefined (absent) for status ready', () => {
    const { observed_value, ...rest } = validRecord()
    const result = validateComponentRecord(rest)
    expect(result.errors).toContainEqual(expect.objectContaining({ field: 'observed_value', code: 'MISSING' }))
  })

  it('reports every violation in one pass, not just the first (status unknown so evidence_ref is not independently gated)', () => {
    const result = validateComponentRecord({})
    expect(result.ok).toBe(false)
    const fields = result.errors.map((e) => e.field).sort()
    expect(fields).toEqual(['component_id', 'status', 'verified_at', 'verified_field'].sort())
  })

  it('reports evidence_ref alongside every other violation when status IS ready/failed', () => {
    const result = validateComponentRecord({ status: 'ready' })
    const fields = result.errors.map((e) => e.field).sort()
    expect(fields).toEqual(['component_id', 'evidence_ref', 'observed_value', 'verified_at', 'verified_field'].sort())
  })
})

describe('validateComponentRecord — ISO-8601 timestamp rejection', () => {
  it('rejects slash-delimited dates', () => {
    const result = validateComponentRecord(validRecord({ verified_at: '2026/07/23' }))
    expect(result.errors).toContainEqual(expect.objectContaining({ field: 'verified_at', code: 'INVALID_TIMESTAMP' }))
  })

  it('rejects a bare epoch number', () => {
    const result = validateComponentRecord(validRecord({ verified_at: 1721755080000 }))
    expect(result.errors).toContainEqual(expect.objectContaining({ field: 'verified_at', code: 'INVALID_TIMESTAMP' }))
  })

  it('rejects missing verified_at', () => {
    const { verified_at, ...rest } = validRecord()
    const result = validateComponentRecord(rest)
    expect(result.errors).toContainEqual(expect.objectContaining({ field: 'verified_at', code: 'INVALID_TIMESTAMP' }))
  })

  it('rejects a nonsense string', () => {
    const result = validateComponentRecord(validRecord({ verified_at: 'not-a-date' }))
    expect(result.errors).toContainEqual(expect.objectContaining({ field: 'verified_at', code: 'INVALID_TIMESTAMP' }))
  })

  it('accepts a fractional-seconds offset timestamp', () => {
    const result = validateComponentRecord(validRecord({ verified_at: '2026-05-28T01:18:00.123+00:00' }))
    expect(result.ok).toBe(true)
  })

  it('rejects rolled-over dates like 2026-02-30 (Feb 30 does not exist)', () => {
    const result = validateComponentRecord(validRecord({ verified_at: '2026-02-30T00:00:00Z' }))
    expect(result.errors).toContainEqual(expect.objectContaining({ field: 'verified_at', code: 'INVALID_TIMESTAMP' }))
  })

  it('rejects invalid hour like 24:00:00 (2026-05-28T24:00:00Z)', () => {
    const result = validateComponentRecord(validRecord({ verified_at: '2026-05-28T24:00:00Z' }))
    expect(result.errors).toContainEqual(expect.objectContaining({ field: 'verified_at', code: 'INVALID_TIMESTAMP' }))
  })
})

// A Date-round-trip approach is a mathematical tautology for ±hh:mm-offset inputs:
// both sides of the comparison undergo identical Date rollover normalization, so a
// calendar-invalid offset timestamp is ALWAYS accepted no matter what. Calendar
// validity must be checked directly against the regex capture groups' integer
// ranges, with no Date re-parsing involved at all.
describe('validateComponentRecord — calendar-range validation with an offset (no Date rollover)', () => {
  it('rejects 2026-02-30 (Feb 30 does not exist) even with a +08:00 offset', () => {
    const result = validateComponentRecord(validRecord({ verified_at: '2026-02-30T00:00:00+08:00' }))
    expect(result.errors).toContainEqual(expect.objectContaining({ field: 'verified_at', code: 'INVALID_TIMESTAMP' }))
  })

  it('rejects hour 24 even with a +08:00 offset', () => {
    const result = validateComponentRecord(validRecord({ verified_at: '2026-05-28T24:00:00+08:00' }))
    expect(result.errors).toContainEqual(expect.objectContaining({ field: 'verified_at', code: 'INVALID_TIMESTAMP' }))
  })

  it('rejects an out-of-range offset of +24:00', () => {
    const result = validateComponentRecord(validRecord({ verified_at: '2026-07-23T10:00:00+24:00' }))
    expect(result.errors).toContainEqual(expect.objectContaining({ field: 'verified_at', code: 'INVALID_TIMESTAMP' }))
  })

  it('accepts Feb 29 on a leap year (2028, divisible by 4)', () => {
    expect(validateComponentRecord(validRecord({ verified_at: '2028-02-29T00:00:00Z' })).ok).toBe(true)
  })

  it('rejects Feb 29 on a non-leap year (2026, not divisible by 4)', () => {
    const result = validateComponentRecord(validRecord({ verified_at: '2026-02-29T00:00:00Z' }))
    expect(result.errors).toContainEqual(expect.objectContaining({ field: 'verified_at', code: 'INVALID_TIMESTAMP' }))
  })

  it('accepts Feb 29 on a century leap year (2000, divisible by 400)', () => {
    expect(validateComponentRecord(validRecord({ verified_at: '2000-02-29T00:00:00Z' })).ok).toBe(true)
  })

  it('rejects Feb 29 on a century non-leap year (1900, divisible by 100 but not 400)', () => {
    const result = validateComponentRecord(validRecord({ verified_at: '1900-02-29T00:00:00Z' }))
    expect(result.errors).toContainEqual(expect.objectContaining({ field: 'verified_at', code: 'INVALID_TIMESTAMP' }))
  })

  it('still accepts a valid +08:00 offset timestamp', () => {
    expect(validateComponentRecord(validRecord({ verified_at: '2026-05-28T09:18:00+08:00' })).ok).toBe(true)
  })

  it('still accepts a valid +00:00 offset timestamp', () => {
    expect(validateComponentRecord(validRecord({ verified_at: '2026-05-28T01:18:00+00:00' })).ok).toBe(true)
  })
})

describe('deriveObjectStatus — truth table', () => {
  const ready = (overrides = {}) => validRecord(overrides)
  const failed = (overrides = {}) => validRecord({ status: 'failed', observed_value: undefined, ...overrides })

  it('empty array -> failed with a reason', () => {
    expect(deriveObjectStatus([])).toEqual({ status: 'failed', reason: 'NO_COMPONENTS_VERIFIED' })
  })

  it('absent (undefined) -> failed with the same reason', () => {
    expect(deriveObjectStatus(undefined)).toEqual({ status: 'failed', reason: 'NO_COMPONENTS_VERIFIED' })
  })

  it('single ready component -> created, no reason', () => {
    expect(deriveObjectStatus([ready()])).toEqual({ status: 'created' })
  })

  it('single failed component -> failed, no reason (distinct from the empty case)', () => {
    expect(deriveObjectStatus([failed()])).toEqual({ status: 'failed' })
  })

  it('every component ready -> created', () => {
    const components = [ready({ component_id: 'grid' }), ready({ component_id: 'chart' })]
    expect(deriveObjectStatus(components)).toEqual({ status: 'created' })
  })

  it('no component ready -> failed', () => {
    const components = [failed({ component_id: 'grid' }), failed({ component_id: 'chart' })]
    expect(deriveObjectStatus(components)).toEqual({ status: 'failed' })
  })

  it('mixed ready/failed -> partial', () => {
    const components = [ready({ component_id: 'grid' }), failed({ component_id: 'chart' })]
    expect(deriveObjectStatus(components)).toEqual({ status: 'partial' })
  })

  it('a structurally invalid record never counts as ready, even with mixed status', () => {
    const malformed = { component_id: 'chart', status: 'ready' } // missing verified_field/verified_at/evidence_ref
    const components = [ready({ component_id: 'grid' }), malformed]
    expect(deriveObjectStatus(components)).toEqual({ status: 'partial' })
  })

  it('all components malformed -> failed (none pass validation, so none are ready)', () => {
    const malformed = { component_id: 'chart', status: 'ready' }
    expect(deriveObjectStatus([malformed])).toEqual({ status: 'failed' })
  })

  it('mixed ready and unverified -> partial (unverified does not count as ready)', () => {
    const components = [ready({ component_id: 'grid' }), validRecord({ component_id: 'chart', status: 'unverified', observed_value: undefined, evidence_ref: undefined })]
    expect(deriveObjectStatus(components)).toEqual({ status: 'partial' })
  })

  it('all unverified -> failed with reason no_components_verified (distinct from no components at all)', () => {
    const components = [
      validRecord({ component_id: 'grid', status: 'unverified', observed_value: undefined, evidence_ref: undefined }),
      validRecord({ component_id: 'chart', status: 'unverified', observed_value: undefined, evidence_ref: undefined }),
    ]
    expect(deriveObjectStatus(components)).toEqual({ status: 'failed', reason: 'NO_COMPONENTS_VERIFIED' })
  })

  it('mixed failed and unverified -> failed (no reason, since a real failure exists)', () => {
    const components = [
      failed({ component_id: 'grid' }),
      validRecord({ component_id: 'chart', status: 'unverified', observed_value: undefined, evidence_ref: undefined }),
    ]
    expect(deriveObjectStatus(components)).toEqual({ status: 'failed' })
  })
})

describe('componentReady — strictly over authoritative component records', () => {
  it('true for a validated ready component', () => {
    const entry = { components: [validRecord({ component_id: 'grid' })] }
    expect(componentReady(entry, 'grid')).toBe(true)
  })

  it('false for a failed component', () => {
    const entry = { components: [validRecord({ component_id: 'grid', status: 'failed', observed_value: undefined })] }
    expect(componentReady(entry, 'grid')).toBe(false)
  })

  it('false for an absent component id', () => {
    const entry = { components: [validRecord({ component_id: 'grid' })] }
    expect(componentReady(entry, 'chart')).toBe(false)
  })

  it('false for an unvalidated (structurally invalid) component record', () => {
    const entry = { components: [{ component_id: 'grid', status: 'ready' }] }
    expect(componentReady(entry, 'grid')).toBe(false)
  })

  it('false when entry.components is absent entirely', () => {
    expect(componentReady({}, 'grid')).toBe(false)
  })

  it('never consults entry.created, entry.location, or entry.status — a fully "created" cached entry with no components is still not ready', () => {
    const entry = {
      created: true,
      status: 'created',
      location: '/MicroStrategyLibrary/app/FAKE/FAKE',
      components: [],
    }
    expect(componentReady(entry, 'grid')).toBe(false)
  })
})

// Checklist 2 / Task 6 (fix A4) — the REAL commit-time WRAPPER shape (atomicUnitCommit.mjs
// / C2.2): `entry.components[]` holds `{ component_id, status, verification: {
// component_id, verified_field, observed_value, verified_at, status, evidence_ref } }`,
// never a bare verification record. componentReady must unwrap `match?.verification ??
// match` the same way hasFailedComponent/deriveStatusFromComponents already do (see their
// describe blocks) — reading `verified_field`/`verified_at`/`evidence_ref` off the WRAPPER
// itself (which lacks them) always fails validateComponentRecord and reports not-ready for
// a genuinely ready committed component.
function wrappedComponent(id, status, overrides = {}) {
  return {
    component_id: id,
    status,
    verification: {
      component_id: id,
      verified_field: 'title',
      observed_value: 'Foo',
      verified_at: '2026-05-04T00:00:30Z',
      status,
      evidence_ref: `objects/X/screenshots/001-${id}.png`,
      ...overrides,
    },
  }
}

describe('componentReady — commit-time WRAPPED shape ({component_id, status, verification}) (checklist 2, Task 6)', () => {
  it('true for a ready wrapped component — the real committed manifest shape', () => {
    const entry = { components: [wrappedComponent('toolbar', 'ready')] }
    expect(componentReady(entry, 'toolbar')).toBe(true)
  })

  it('false for a failed wrapped component', () => {
    const entry = { components: [wrappedComponent('grid', 'failed', { observed_value: undefined })] }
    expect(componentReady(entry, 'grid')).toBe(false)
  })

  it('a PARTIAL object still reports the ready wrapped sibling as ready and the failed sibling as not', () => {
    const entry = {
      components: [
        wrappedComponent('toolbar', 'ready'),
        wrappedComponent('grid', 'failed', { observed_value: undefined }),
      ],
    }
    expect(componentReady(entry, 'toolbar')).toBe(true)
    expect(componentReady(entry, 'grid')).toBe(false)
  })

  it('false for a wrapped component whose nested verification is structurally invalid (malformed evidence never counts, wrapped or not)', () => {
    const entry = {
      components: [{ component_id: 'panel', status: 'ready', verification: { component_id: 'panel', status: 'ready' } }],
    }
    expect(componentReady(entry, 'panel')).toBe(false)
  })

  // Decision (documented): post-C2.2 commit validation a wrapper's own `status` can never
  // disagree with its nested `verification.status` (atomicUnitCommit.mjs rejects that
  // combination as OBJECT_COMPONENT_STATUS_CONFLICT before it ever reaches the manifest) —
  // but hand-built/fixture data can still construct the disagreement. When it does, the
  // UNWRAPPED verification record's own status governs, never the wrapper's — the same rule
  // deriveStatusFromComponents/hasFailedComponent already encode by unwrapping before ever
  // reading `.status`.
  it('a wrapper claiming "ready" whose nested verification says "failed" is NOT ready — the verification record governs', () => {
    const entry = { components: [wrappedComponent('panel', 'ready', { status: 'failed', observed_value: undefined })] }
    expect(componentReady(entry, 'panel')).toBe(false)
  })

  it('a wrapper claiming "failed" whose nested verification says "ready" IS ready — the verification record governs, not the wrapper', () => {
    const entry = { components: [wrappedComponent('panel', 'failed', { status: 'ready' })] }
    expect(componentReady(entry, 'panel')).toBe(true)
  })
})

// Checklist 2 / Task 6 (fix A4) — hasFailedComponent is the single "is this object a retry
// candidate" predicate, shared by object-provisioning/objectCreationStage.mjs's legacy pending filter and
// objectCreatorBuilder.mjs's retry-scoped prompt builders.
describe('hasFailedComponent — retry-candidate predicate (checklist 2, Task 6)', () => {
  it('true for a bare validated failed verification record', () => {
    const entry = { components: [validRecord({ component_id: 'grid', status: 'failed', observed_value: undefined })] }
    expect(hasFailedComponent(entry)).toBe(true)
  })

  it('true for a WRAPPED component ({component_id, status, verification}) whose verification is a validated failed record — the commit-time manifest shape (atomicUnitCommit.mjs)', () => {
    const entry = {
      components: [{
        component_id: 'grid',
        status: 'failed',
        verification: validRecord({ component_id: 'grid', status: 'failed', observed_value: undefined }),
      }],
    }
    expect(hasFailedComponent(entry)).toBe(true)
  })

  it('false when every component is ready', () => {
    const entry = { components: [validRecord({ component_id: 'panel' })] }
    expect(hasFailedComponent(entry)).toBe(false)
  })

  it('false for an unvalidated (structurally invalid) failed-status record — malformed evidence never counts', () => {
    const entry = { components: [{ component_id: 'grid', status: 'failed' }] } // missing required fields
    expect(hasFailedComponent(entry)).toBe(false)
  })

  it('false when components is absent or empty', () => {
    expect(hasFailedComponent({})).toBe(false)
    expect(hasFailedComponent({ components: [] })).toBe(false)
  })

  it('false for a nullish entry', () => {
    expect(hasFailedComponent(null)).toBe(false)
    expect(hasFailedComponent(undefined)).toBe(false)
  })
})

describe('classifyAdvisoryClaims — real legacy.json entries', () => {
  it('classifies location as advisory on a real created entry with no component records', () => {
    const entry = findEntry('QA-BCED4819-FreeformGroup12-Dashboard')
    expect(entry.location).toBeTruthy()
    const claims = classifyAdvisoryClaims(entry)
    expect(claims).toContainEqual({ field: 'location', value: entry.location, reason: 'no_live_evidence' })
  })

  it('classifies result_path (presence-only file claim) on the same real entry', () => {
    const entry = findEntry('QA-BCED4819-FreeformGroup12-Dashboard')
    const claims = classifyAdvisoryClaims(entry)
    expect(claims).toContainEqual({ field: 'result_path', value: entry.result_path, reason: 'no_live_evidence' })
  })

  it('classifies errors[].screenshot as a presence-only file claim on the GlobalLegendCohort partial entry', () => {
    const entry = findEntry('QA-BCED4819-GlobalLegendCohort-Dashboard')
    const screenshotPath = entry.errors[0].screenshot
    expect(screenshotPath).toBeTruthy()
    const claims = classifyAdvisoryClaims(entry)
    expect(claims).toContainEqual({ field: 'errors[].screenshot', value: screenshotPath, reason: 'no_live_evidence' })
    // location + result_path are cached on this entry too.
    expect(claims).toContainEqual({ field: 'location', value: entry.location, reason: 'no_live_evidence' })
  })

  it('classifies synthetic object_id / grid_col_ids / row_count / rows claims when present', () => {
    const entry = {
      object_id: 'B7CA92F04B9FAE8D941C3E9B7E0CD754',
      grid_col_ids: { 客户: 'customer0' },
      row_count: 86,
      rows: 86,
    }
    const claims = classifyAdvisoryClaims(entry)
    const fields = claims.map((c) => c.field).sort()
    expect(fields).toEqual(['grid_col_ids', 'object_id', 'row_count', 'rows'])
    expect(claims.every((c) => c.reason === 'no_live_evidence')).toBe(true)
  })

  it('a full component-aware entry with live evidence classifies NOTHING for verified fields', () => {
    const base = findEntry('QA-BCED4819-FreeformGroup12-Dashboard')
    const entry = {
      ...base,
      components: [
        validRecord({ component_id: 'location-check', verified_field: 'location', observed_value: base.location }),
        validRecord({ component_id: 'result-path-check', verified_field: 'result_path', observed_value: base.result_path }),
      ],
    }
    expect(classifyAdvisoryClaims(entry)).toEqual([])
  })

  it('a component-aware entry only excludes the SPECIFIC fields it verified, not siblings', () => {
    const base = findEntry('QA-BCED4819-GlobalLegendCohort-Dashboard')
    const entry = {
      ...base,
      components: [
        validRecord({ component_id: 'location-check', verified_field: 'location', observed_value: base.location }),
      ],
    }
    const claims = classifyAdvisoryClaims(entry)
    expect(claims.some((c) => c.field === 'location')).toBe(false)
    expect(claims.some((c) => c.field === 'result_path')).toBe(true)
  })

  it('returns [] for an entry with none of the cached claim fields present', () => {
    expect(classifyAdvisoryClaims({ name: 'X', status: 'pending' })).toEqual([])
  })

  it('returns [] for a nullish entry', () => {
    expect(classifyAdvisoryClaims(null)).toEqual([])
    expect(classifyAdvisoryClaims(undefined)).toEqual([])
  })

  it('a field backed by a validated failed record is excluded from advisory claims (has live evidence of contradiction)', () => {
    const entry = {
      location: '/MicroStrategyLibrary/app/FAKE',
      components: [
        validRecord({ component_id: 'location-check', verified_field: 'location', status: 'failed', observed_value: undefined }),
      ],
    }
    const claims = classifyAdvisoryClaims(entry)
    expect(claims.some((c) => c.field === 'location')).toBe(false)
  })

  it('a field without any validated record remains classified as advisory, even if a sibling field has a failed record', () => {
    const entry = {
      location: '/MicroStrategyLibrary/app/FAKE',
      result_path: '/path/to/result.json',
      components: [
        validRecord({ component_id: 'location-check', verified_field: 'location', status: 'failed', observed_value: undefined }),
      ],
    }
    const claims = classifyAdvisoryClaims(entry)
    expect(claims.some((c) => c.field === 'location')).toBe(false)
    expect(claims.some((c) => c.field === 'result_path')).toBe(true)
  })
})

// Task 7 (release) — readyComponentIds: the shared "list of verified capability ids" helper
// consumed by the inventory-sync hook when recording a partial object's ready components.
describe('readyComponentIds', () => {
  it('lists only the ready component ids, in order, from a mixed ready/failed entry', () => {
    const entry = {
      components: [
        { component_id: 'grid', status: 'ready', verification: validRecord({ component_id: 'grid' }) },
        { component_id: 'chart', status: 'failed', verification: validRecord({ component_id: 'chart', status: 'failed', observed_value: undefined }) },
        { component_id: 'title', status: 'ready', verification: validRecord({ component_id: 'title' }) },
      ],
    }
    expect(readyComponentIds(entry)).toEqual(['grid', 'title'])
  })

  it('excludes a structurally invalid "ready"-labeled record (malformed evidence never counts)', () => {
    const entry = { components: [{ component_id: 'grid', status: 'ready' }] } // no verification, no required fields
    expect(readyComponentIds(entry)).toEqual([])
  })

  it('returns [] when components is absent, empty, or the entry is nullish', () => {
    expect(readyComponentIds({})).toEqual([])
    expect(readyComponentIds({ components: [] })).toEqual([])
    expect(readyComponentIds(null)).toEqual([])
    expect(readyComponentIds(undefined)).toEqual([])
  })

  it('accepts bare (unwrapped) verification records directly, not only the {verification} wrapper', () => {
    const entry = { components: [validRecord({ component_id: 'panel' })] }
    expect(readyComponentIds(entry)).toEqual(['panel'])
  })
})
