import { buildObjectEntryFields } from '../../lib/unit-commit/commitObjectManifestSync.mjs'
import { expect, it } from 'vitest'
import { assertReviewedFixtureCompatibility } from '../../lib/object-provisioning/reviewedFixtureCompatibility.mjs'
import { resolveCloneRoutes } from '../../lib/object-provisioning/cloneRecipe.mjs'
import { deferOutOfScopeEntries, undeferEntries } from '../../lib/object-provisioning/scopeDeferral.mjs'
import { updateEntryStatus } from '../../lib/object-provisioning/objectsManifest.mjs'

const AT = '2026-10-20T01:00:00.000Z'
const ID = 'a'.repeat(32)
const base = { name: 'Base', source: 'inventory', object_type: 'report', object_id: ID, created: true, status: 'created', creation_steps: 'Open exact reviewed data', folder_path: '\\QA' }
const clone = { name: 'Scratch', source: 'clone', object_type: 'report', clone_of: 'Base', clone_owner: { scenario_id: 'scenario-02' }, created: false, status: 'pending', creation_steps: 'Reviewed recipe', depends_on: ['Base'] }
const fixture = () => ({ strategy_objects: [base, clone], standalone_files: [], creation_invariants: ['Use reviewed source'], deferred: ['Preserve planned declaration'] })
const check = (reviewedBaseline, liveObjects, lifecycleContext = {}) => assertReviewedFixtureCompatibility({ reviewedBaseline, liveObjects, lifecycleContext })
const patch = (a, name, fields) => ({ ...a, strategy_objects: a.strategy_objects.map((e) => e.name === name ? { ...e, ...fields } : e) })

it('accepts unchanged and scalar creation/status/new identity without mutating either input', () => {
  const baseline = fixture()
  const live = patch(baseline, 'Scratch', { status: 'created', created: true, object_id: 'b'.repeat(32) })
  const saved = structuredClone({ baseline, live })
  expect(() => check(baseline, baseline)).not.toThrow()
  expect(() => check(baseline, live)).not.toThrow()
  expect({ baseline, live }).toEqual(saved)
})
it('derives the clone default recipe from reviewed data and pins its source and route', () => {
  const baseline = fixture()
  const live = resolveCloneRoutes({ aggregate: baseline }).aggregate
  expect(() => check(baseline, live)).not.toThrow()
  expect(() => check(baseline, patch(live, 'Scratch', { creation_steps: 'Illicit recipe' }))).toThrow()
  expect(() => check(baseline, patch(live, 'Scratch', { clone_route: 'independent' }))).toThrow()
})
it('replays legal defer/undefer while retaining planned deferred declarations', () => {
  const baseline = deferOutOfScopeEntries({ aggregate: fixture(), deferredAliases: ['Scratch'], deferredAt: AT })
  const scope = { segments: [{ index: 2, created_at: AT, selected_ids: ['scenario-02--Library--authoring'], added_scenario_ids: ['scenario-02'] }] }
  const live = undeferEntries({ aggregate: baseline, scenarioIds: ['scenario-02'], undeferredAt: AT, segment: 2 })
  expect(() => check(baseline, live, { scope })).not.toThrow()
  expect(() => check(baseline, live)).toThrow()
  expect(() => check(baseline, { ...live, deferred: [] }, { scope })).toThrow()
})
const record = (id, status) => ({ component_id: id, verified_field: id, observed_value: id, verified_at: AT, evidence_ref: 'evidence/safe.png', status })
it('replays component retry outcomes and retained ready components through real status derivation', () => {
  const baseline = fixture()
  const components = [record('grid', 'ready'), record('filter', 'failed')]
  const fields = { status: 'partial', errors: [], result_path: 'objects/Scratch/result.json', last_attempt_at: AT, attempts: 1, components }
  const partial = updateEntryStatus(baseline, 'Scratch', fields)
  expect(() => check(baseline, partial)).not.toThrow()
  const retried = updateEntryStatus(partial, 'Scratch', { ...fields, attempts: 2, status: 'created', components: [record('filter', 'ready')] })
  expect(() => check(baseline, retried)).not.toThrow()
  expect(() => check(baseline, patch(retried, 'Scratch', { created: false }))).toThrow()
})
it('derives standalone reconciliation paths/advisory from reviewed target', () => {
  const baseline = { strategy_objects: [], standalone_files: [{ name: 'input.csv', target_path: 'test-data/input.csv', definition: { rows: 5 } }] }
  const live = updateEntryStatus(baseline, 'input.csv', { status: 'created', created: true, errors: [], result_path: 'test-data/input.csv', usage_path: 'test-data/input.csv.usage.json', last_attempt_at: AT, attempts: 1, advisory: [{ field: 'presence_only', value: 'test-data/input.csv', reason: 'no_live_evidence' }] })
  expect(() => check(baseline, live)).not.toThrow()
  expect(() => check(baseline, { ...live, standalone_files: [{ ...live.standalone_files[0], usage_path: '/another/path' }] })).toThrow()
})
it.each([
  { object_id: 'c'.repeat(32) }, { source: 'operator' }, { reused_from_inventory: true }, { target_location: '\\Elsewhere' },
  { typed_payload: { filter: 'different' } }, { creation_definition: { changed: true } }, { unknown_field: 'new intent' },
])('rejects changed reviewed existing fixture declarations %j', (fields) => {
  const baseline = fixture()
  expect(() => check(baseline, baseline)).not.toThrow()
  expect(() => check(baseline, patch(baseline, 'Base', fields))).toThrow()
})
it('rejects provisioning a deferred clone without an authorized undefer transition', () => {
  const baseline = deferOutOfScopeEntries({ aggregate: fixture(), deferredAliases: ['Scratch'], deferredAt: AT })
  const live = patch(baseline, 'Scratch', { status: 'created', created: true, object_id: 'b'.repeat(32) })
  expect(() => check(baseline, live)).toThrow('CHECKPOINT_REVIEW_REQUIRED')
})
it('derives a clone recipe using a permitted generated base identity without rerouting live declarations', () => {
  const fresh = { ...base, source: 'seed', object_id: undefined, created: false, status: 'pending' }
  const baseline = { ...fixture(), strategy_objects: [fresh, clone] }
  const materialized = patch(baseline, 'Base', { object_id: 'd'.repeat(32), status: 'created', created: true })
  const live = resolveCloneRoutes({ aggregate: materialized }).aggregate
  expect(() => check(baseline, live)).not.toThrow()
  expect(() => check(baseline, patch(live, 'Scratch', { source_object_id: ID }))).toThrow()
})

it.each([false, true].flatMap((wrapped) => [false, true].map((metadata) => ({ wrapped, metadata }))))('preserves production component projection metadata=$metadata wrapped=$wrapped', ({ wrapped, metadata }) => {
  const baseline = fixture()
  const verification = { ...record('grid', 'ready'), ...(metadata ? { notes: 'Observed intended result', optional_evidence: { count: 2 } } : {}) }
  const component = wrapped ? { component_id: 'grid', status: 'ready', verification, ...(metadata ? { notes: 'Wrapper observation' } : {}) } : verification
  const fields = buildObjectEntryFields({ unitId: 'Scratch', result: { components: [component] }, objectStatus: 'created', canonicalErrors: [], attempt: 1, hasComponents: true, lastAttemptAt: AT })
  const live = updateEntryStatus(baseline, 'Scratch', fields)
  expect(() => check(baseline, live)).not.toThrow()
  expect(() => check(baseline, patch(live, 'Scratch', { creation_definition: { different: true } }))).toThrow()
})
it('preserves matrix object identity while replaying real per-object component outcomes', () => {
  const baseline = { schema_version: 'sub-object-v1', objects: [{ id: 'V1', name: 'Grid', type: 'visualization', definition: { grid: true } }], chapters: [{ id: 'C1', pages: [{ id: '1.1', objects: ['V1'] }] }] }
  const live = updateEntryStatus(baseline, '1.1', { objects: [{ id: 'V1', status: 'created', errors: [], components: [{ ...record('grid', 'ready'), notes: 'Live metadata' }] }] })
  expect(() => check(baseline, live)).not.toThrow()
  expect(() => check(baseline, { ...live, objects: live.objects.map((e) => ({ ...e, definition: { grid: false } })) })).toThrow()
})

it('binds aggregate fixture mappings and preserves unknown declared properties', () => {
  const baseline = { ...fixture(), iteration_fixture_bindings: [{ source_scenario_id: 'scenario-01', fixture_name: 'Base' }], unknown_contract: { required: true } }
  expect(() => check(baseline, baseline)).not.toThrow()
  expect(() => check(baseline, { ...baseline, iteration_fixture_bindings: [{ source_scenario_id: 'scenario-01', fixture_name: 'Scratch' }] })).toThrow()
  expect(() => check(baseline, { ...baseline, unknown_contract: { required: false } })).toThrow()
})
