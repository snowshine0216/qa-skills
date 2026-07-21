import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import { join, dirname } from 'node:path'
import { fileURLToPath } from 'node:url'
import { normalizeSeed } from '../../lib/object-provisioning/seedNormalizer.mjs'

const HERE = dirname(fileURLToPath(import.meta.url))
const matrixSeed = () => JSON.parse(readFileSync(join(HERE, '..', 'fixtures', 'subObjectV1', 'matrix.json'), 'utf8'))
// Committed fixture, not the developer's mutable output/ tree (drift-remediation
// plan §2.4). These are the identical bytes that shipped in f812fe1a, relocated
// with `git mv`; the SHA-256 in the adjacent provenance.json is unchanged from
// that commit, so the round-trip expectations below are provably unaffected by
// the move. fixtureProvenance.test.mjs fails if the bytes ever drift from it.
const BCDA_FIXTURE = join(HERE, '..', 'fixtures', 'seedNormalizer', 'BCDA-9155', 'objects_to_create.json')

describe('normalizeSeed — empty input', () => {
  it('returns empty arrays for empty seed', () => {
    const out = normalizeSeed({}, 'X-1')
    expect(out.standalone_files).toEqual([])
    expect(out.strategy_objects).toEqual([])
    expect(out.typed_index).toEqual({ dashboard: [], personal_view: [], document: [], user: [] })
    expect(out.seed_metadata).toEqual({})
  })
})

describe('normalizeSeed — category mapping', () => {
  it('flattens dashboards into strategy_objects with object_type=dashboard', () => {
    const out = normalizeSeed({
      dashboards: [{ name: 'DSH_X', created: true, shape: { pages: 1 }, purpose: 'p',
        creation_spec: { steps: ['step a', 'step b'] } }],
    }, 'X-1')
    expect(out.strategy_objects).toHaveLength(1)
    const obj = out.strategy_objects[0]
    expect(obj.name).toBe('DSH_X')
    expect(obj.object_type).toBe('dashboard')
    expect(obj.created).toBe(true)
    expect(obj.creation_steps).toBe('step a\nstep b')
    expect(obj.typed_payload).toEqual({ shape: { pages: 1 }, purpose: 'p' })
    expect(obj.source).toBe('seed')
    expect(out.typed_index.dashboard).toEqual(['DSH_X'])
  })

  it('flattens personal_views with owner/source_dashboard/captured_manipulations preserved', () => {
    const out = normalizeSeed({
      personal_views: [{
        name: 'PV_X', created: true, owner: 'mstr1', source_dashboard: 'DSH_A',
        captured_manipulations: ['Sort x1'], verified: 'replays cleanly',
        creation_spec: { steps: ['s1'] },
      }],
    }, 'X-1')
    expect(out.strategy_objects[0].object_type).toBe('personal_view')
    expect(out.strategy_objects[0].typed_payload).toEqual({
      owner: 'mstr1', source_dashboard: 'DSH_A',
      captured_manipulations: ['Sort x1'], verified: 'replays cleanly',
    })
    expect(out.typed_index.personal_view).toEqual(['PV_X'])
  })

  it('flattens documents with documentID/shape preserved', () => {
    const out = normalizeSeed({
      documents: [{ name: 'DOC_X', created: true, documentID: 'abc123', shape: { type: 'rsd' },
        creation_spec: { steps: ['s'] } }],
    }, 'X-1')
    expect(out.strategy_objects[0].object_type).toBe('document')
    expect(out.strategy_objects[0].typed_payload).toEqual({ documentID: 'abc123', shape: { type: 'rsd' } })
  })

  it('flattens users with profile preserved', () => {
    const out = normalizeSeed({
      users: [{ name: 'USR_X', created: false, profile: 'no-access user' }],
    }, 'X-1')
    expect(out.strategy_objects[0].object_type).toBe('user')
    expect(out.strategy_objects[0].typed_payload).toEqual({ profile: 'no-access user' })
  })

  it('passes flat strategy_objects through unchanged but tags source=seed', () => {
    const out = normalizeSeed({
      strategy_objects: [{ name: 'QA-X', object_type: 'dashboard', target_location: '/Shared/X/',
        scenarios: ['s-01'], created: false }],
    }, 'X-1')
    expect(out.strategy_objects[0].name).toBe('QA-X')
    expect(out.strategy_objects[0].target_location).toBe('/Shared/X/')
    expect(out.strategy_objects[0].scenarios).toEqual(['s-01'])
    expect(out.strategy_objects[0].source).toBe('seed')
  })

  it('routes standalone_files into the standalone_files array', () => {
    const out = normalizeSeed({
      standalone_files: [{ name: 'f.csv', target_path: 'test-data/f.csv', format: 'csv',
        scenarios: ['s-01'], created: false }],
    }, 'X-1')
    expect(out.standalone_files).toHaveLength(1)
    expect(out.standalone_files[0].name).toBe('f.csv')
    expect(out.standalone_files[0].source).toBe('seed')
    expect(out.strategy_objects).toEqual([])
  })
})

describe('normalizeSeed — field defaults', () => {
  it('defaults created=false when absent', () => {
    const out = normalizeSeed({ dashboards: [{ name: 'D' }] }, 'X-1')
    expect(out.strategy_objects[0].created).toBe(false)
  })

  it('joins creation_spec.steps with newlines (single step → no newline)', () => {
    const out = normalizeSeed({ dashboards: [{ name: 'D', creation_spec: { steps: ['only step'] } }] }, 'X-1')
    expect(out.strategy_objects[0].creation_steps).toBe('only step')
  })

  it('leaves creation_steps empty when creation_spec is absent', () => {
    const out = normalizeSeed({ dashboards: [{ name: 'D' }] }, 'X-1')
    expect(out.strategy_objects[0].creation_steps).toBe('')
  })

  it('seeds env_info to {} for every flattened entry', () => {
    const out = normalizeSeed({ dashboards: [{ name: 'D' }] }, 'X-1')
    expect(out.strategy_objects[0].env_info).toEqual({})
  })

  it('copies purpose into when_to_use when present', () => {
    const out = normalizeSeed({ dashboards: [{ name: 'D', purpose: 'For tests' }] }, 'X-1')
    expect(out.strategy_objects[0].when_to_use).toBe('For tests')
  })

  it('leaves when_to_use undefined when purpose absent', () => {
    const out = normalizeSeed({ dashboards: [{ name: 'D' }] }, 'X-1')
    expect(out.strategy_objects[0].when_to_use).toBeUndefined()
  })
})

describe('normalizeSeed — validation', () => {
  it('throws when a typed entry is missing name', () => {
    expect(() => normalizeSeed({ dashboards: [{ created: true }] }, 'X-1'))
      .toThrow(/name.*required/i)
  })

  it('dedupes within a single category (later wins, warns)', () => {
    const out = normalizeSeed({
      dashboards: [
        { name: 'D', purpose: 'first' },
        { name: 'D', purpose: 'second' },
      ],
    }, 'X-1')
    expect(out.strategy_objects).toHaveLength(1)
    expect(out.strategy_objects[0].when_to_use).toBe('second')
    expect(out.warnings).toContainEqual(expect.stringMatching(/duplicate.*D/i))
    expect(out.typed_index.dashboard).toHaveLength(1)
  })

  it('throws when the same name appears in two categories', () => {
    expect(() => normalizeSeed({
      dashboards: [{ name: 'X' }],
      documents: [{ name: 'X' }],
    }, 'X-1')).toThrow(/X.*dashboard.*document/i)
  })
})

describe('normalizeSeed — seed_metadata', () => {
  it('bundles creation_invariants/best_effort_setup_notes/backward_compatibility_notes', () => {
    const out = normalizeSeed({
      creation_invariants: { object_ids: 'not pinned' },
      best_effort_setup_notes: ['note 1'],
      backward_compatibility_notes: ['note A'],
    }, 'X-1')
    expect(out.seed_metadata).toEqual({
      creation_invariants: { object_ids: 'not pinned' },
      best_effort_setup_notes: ['note 1'],
      backward_compatibility_notes: ['note A'],
    })
  })

  it('omits keys from seed_metadata when source field absent', () => {
    const out = normalizeSeed({ dashboards: [{ name: 'D' }] }, 'X-1')
    expect(out.seed_metadata).toEqual({})
  })
})

describe('normalizeSeed — BCDA-9155 fixture round-trip', () => {
  it('normalizes the real fixture to 38 entries with the expected category breakdown', () => {
    const raw = JSON.parse(readFileSync(BCDA_FIXTURE, 'utf8'))
    const out = normalizeSeed(raw, 'BCDA-9155')
    expect(out.strategy_objects).toHaveLength(38)
    expect(out.typed_index.dashboard).toHaveLength(9)
    expect(out.typed_index.personal_view).toHaveLength(23)
    expect(out.typed_index.document).toHaveLength(1)
    expect(out.typed_index.user).toHaveLength(5)
  })

  it('preserves PV_ChangeFilter captured_manipulations in typed_payload', () => {
    const raw = JSON.parse(readFileSync(BCDA_FIXTURE, 'utf8'))
    const out = normalizeSeed(raw, 'BCDA-9155')
    const pv = out.strategy_objects.find(o => o.name === 'PV_ChangeFilter')
    expect(pv).toBeDefined()
    expect(pv.object_type).toBe('personal_view')
    expect(pv.typed_payload.source_dashboard).toBe('DSH_BasicFilter')
    expect(pv.typed_payload.captured_manipulations).toEqual(expect.arrayContaining([
      expect.stringMatching(/Filter value change/),
    ]))
  })

  it('promotes DOC_BaseReport.documentID into typed_payload', () => {
    const raw = JSON.parse(readFileSync(BCDA_FIXTURE, 'utf8'))
    const out = normalizeSeed(raw, 'BCDA-9155')
    const doc = out.strategy_objects.find(o => o.name === 'DOC_BaseReport')
    expect(doc.object_type).toBe('document')
    expect(doc.typed_payload.documentID).toBe('FF5DF31F1B4A2AFA398563B296C22937')
  })
})

describe('normalizeSeed — sub-object-v1 pass-through', () => {
  it('preserves chapters/objects/environment/conventions and does not flatten', () => {
    const out = normalizeSeed(matrixSeed(), 'BCED-4819')
    expect(out.schema_version).toBe('sub-object-v1')
    expect(out.chapters).toHaveLength(8)
    expect(out.objects).toHaveLength(102)
    expect(out.environment.target_location).toBe('/Shared Reports/BCED-4819/')
    expect(out.conventions).toBeDefined()
    expect(out.open_questions).toBeDefined()
    // legacy arrays present but empty so downstream readers see nothing legacy
    expect(out.strategy_objects).toEqual([])
    expect(out.standalone_files).toEqual([])
    expect(out.seed_metadata.schema).toBe('sub-object-v1')
    expect(out.seed_metadata.objects_count).toBe(102)
    expect(out.seed_metadata.chapters_count).toBe(8)
  })
  it('does not throw on the matrix object lacking a top-level name', () => {
    expect(() => normalizeSeed(matrixSeed(), 'BCED-4819')).not.toThrow()
  })
})
