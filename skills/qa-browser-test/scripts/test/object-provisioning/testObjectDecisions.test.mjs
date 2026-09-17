// Stage 5 apply of qbt-test-objects-decisions/v1 — S1.5 of
// docs/plans/qbt-object-manifest-continuation/s1-work-items.json.
// Pure applyTestObjectDecisions plus the once-per-digest I/O guard
// (events.jsonl test_object_decisions_applied). Driven by the bcin9446
// shared fixture: create_new must clear every reuse marker (CI-3) and
// reuse_inventory must not rewrite source on an already-reused same oid (XS-1).
import { mkdtempSync, readFileSync, readdirSync, rmSync, statSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
import { canonicalLeanJson, sha256Bytes } from '../../../../../lib/canonical-json.mjs'
import { applyDecisionsOnce, applyTestObjectDecisions } from '../../lib/object-provisioning/testObjectDecisions.mjs'
import { buildTestObjectManifest, testObjectManifestDigest } from '../../lib/object-provisioning/testObjectManifest.mjs'
import { installObjectsManifest } from '../../lib/object-provisioning/objectsRepository.mjs'
import { appendEvent } from '../../lib/unit-commit/eventsLogger.mjs'

const FIXTURE_DIR = new URL('../fixtures/bcin9446-shared-fixture/', import.meta.url)
const ALIAS = 'RPT_NormalObjectPrompt'
const OID = '0C8EF0EE9F4988A505BC08B2A2E1D2DD'
const OPERATOR_OID = 'ABCDEF0123456789ABCDEF0123456789'
const OPERATOR_FOLDER = 'Shared Reports/BCIN-9446/Operator'
const DECIDED_AT = '2026-09-16T12:00:00.000Z'
const CREATE_PREFIX = 'OPERATOR DECISION create_new'

const readFixture = (name) => JSON.parse(readFileSync(new URL(name, FIXTURE_DIR), 'utf8'))

const fixtureInputs = () => ({
  aggregate: readFixture('objects_aggregate.json'),
  inventoryManifest: readFixture('inventory_reuse_manifest.json'),
  scenarios: readFixture('scenarios.json'),
  runId: 'BCIN-9446',
  generatedAt: '2026-09-16T00:00:00.000Z',
})

const fixtureBundle = () => {
  const inputs = fixtureInputs()
  const manifest = buildTestObjectManifest(inputs)
  return { aggregate: inputs.aggregate, manifest }
}

const decisionsDoc = (manifest, overlay = {}) => ({
  schema_version: 1,
  manifest_sha256: testObjectManifestDigest(manifest),
  decided_by: 'operator',
  decided_at: DECIDED_AT,
  decisions: manifest.rows.map((row) => ({
    alias: row.alias,
    ...(overlay[row.alias] ?? { decision: 'reuse_inventory' }),
  })),
})

const entryNamed = (aggregate, alias) => aggregate.strategy_objects.find((entry) => entry.name === alias)

const objectStoreSnapshot = (runDir) => {
  const root = join(runDir, 'objects_to_create')
  const walk = (dir) => readdirSync(dir).sort().flatMap((name) => {
    const path = join(dir, name)
    return statSync(path).isDirectory() ? walk(path) : [`${path.slice(root.length + 1)}\n${readFileSync(path, 'utf8')}`]
  })
  return walk(root).join('\n---\n')
}

describe('applyTestObjectDecisions', () => {
  it('create_new decision clears every reuse marker so the object becomes pending and dispatchable with a fresh-create instruction', () => {
    const { aggregate, manifest } = fixtureBundle()
    const before = structuredClone(aggregate)
    const originalSteps = entryNamed(aggregate, ALIAS).creation_steps
    const decisions = decisionsDoc(manifest, { [ALIAS]: { decision: 'create_new' } })

    const result = applyTestObjectDecisions({ aggregate, decisions, manifest })
    const stamped = entryNamed(result.aggregate, ALIAS)

    expect(stamped.reused_from_inventory).toBe(false)
    expect(stamped.created).toBe(false)
    expect(stamped.status).toBe('pending')
    expect(stamped.object_id).toBeNull()
    expect(stamped.feasibility.creation_route).toBe('create')
    expect(stamped.operator_confirmed_reuse).toBeUndefined()
    expect(stamped.source).toBe('seed')
    expect(stamped.creation_steps.startsWith(CREATE_PREFIX)).toBe(true)
    expect(stamped.creation_steps_before_decision).toBe(originalSteps)
    expect(result.aggregate.strategy_objects.filter((entry) => entry.name !== ALIAS))
      .toEqual(before.strategy_objects.filter((entry) => entry.name !== ALIAS))
    expect(result.changes).toEqual([{ alias: ALIAS, from: 'reuse_inventory', to: 'create_new' }])
    expect(aggregate).toEqual(before)

    const again = applyTestObjectDecisions({ aggregate: result.aggregate, decisions, manifest })
    expect(again.changes).toEqual([])
    expect(again.aggregate).toEqual(result.aggregate)
  })

  it('reuse_inventory on an already reused entry with the same oid is a no-op and does not rewrite source', () => {
    const { aggregate, manifest } = fixtureBundle()
    const before = structuredClone(aggregate)
    const decisions = decisionsDoc(manifest)

    const result = applyTestObjectDecisions({ aggregate, decisions, manifest })
    const stamped = entryNamed(result.aggregate, ALIAS)

    expect(stamped.source).toBe('seed')
    expect(stamped.object_id).toBe(OID)
    expect(stamped.reused_from_inventory).toBe(true)
    expect(result.changes).toEqual([])
    expect(result.aggregate).toEqual(before)
    expect(aggregate).toEqual(before)
  })

  it('operator_provided decision stamps source operator with the given oid and folder', () => {
    const { aggregate, manifest } = fixtureBundle()
    const before = structuredClone(aggregate)
    const decisions = decisionsDoc(manifest, {
      [ALIAS]: { decision: 'operator_provided', object_id: OPERATOR_OID, folder_path: OPERATOR_FOLDER },
    })

    const result = applyTestObjectDecisions({ aggregate, decisions, manifest })
    const stamped = entryNamed(result.aggregate, ALIAS)

    expect(stamped.source).toBe('operator')
    expect(stamped.object_id).toBe(OPERATOR_OID)
    expect(stamped.folder_path).toBe(OPERATOR_FOLDER)
    expect(stamped.created).toBe(true)
    expect(stamped.status).toBe('created')
    expect(stamped.reused_from_inventory).toBe(false)
    expect(result.changes).toEqual([{ alias: ALIAS, from: 'reuse_inventory', to: 'operator_provided' }])
    expect(aggregate).toEqual(before)
  })

  it('all-reuse_inventory decisions over the fixture produce no changes and an aggregate deep-equal to the input', () => {
    const { aggregate, manifest } = fixtureBundle()
    const before = structuredClone(aggregate)
    const result = applyTestObjectDecisions({ aggregate, decisions: decisionsDoc(manifest), manifest })
    expect(result.changes).toEqual([])
    expect(result.aggregate).toEqual(before)
    expect(aggregate).toEqual(before)
  })

  it('stale decisions digest throws TEST_OBJECTS_DECISIONS_STALE before any change', () => {
    const { aggregate, manifest } = fixtureBundle()
    const before = structuredClone(aggregate)
    const decisions = { ...decisionsDoc(manifest), manifest_sha256: '0'.repeat(64) }
    let thrown = null
    try {
      applyTestObjectDecisions({ aggregate, decisions, manifest })
    } catch (error) {
      thrown = error
    }
    expect(thrown).toBeInstanceOf(Error)
    expect(thrown.code).toBe('TEST_OBJECTS_DECISIONS_STALE')
    expect(aggregate).toEqual(before)
  })
})

describe('applyDecisionsOnce', () => {
  let runDir
  afterEach(() => { if (runDir) rmSync(runDir, { recursive: true, force: true }) })

  it('applyDecisionsOnce skips when events already hold the decisions digest', async () => {
    runDir = mkdtempSync(join(tmpdir(), 'qbt-decisions-once-'))
    const { aggregate, manifest } = fixtureBundle()
    const decisions = decisionsDoc(manifest, { [ALIAS]: { decision: 'create_new' } })
    await installObjectsManifest(runDir, aggregate, { expectedFormat: 'missing' })
    writeFileSync(join(runDir, 'test_objects_manifest.json'), `${JSON.stringify(manifest, null, 2)}\n`)
    writeFileSync(join(runDir, 'test_objects_decisions.json'), `${JSON.stringify(decisions, null, 2)}\n`)
    const digest = sha256Bytes(canonicalLeanJson(decisions))
    await appendEvent(runDir, {
      kind: 'test_object_decisions_applied',
      stage: 'object_creation',
      attempt: 1,
      id: digest,
      decisions_sha256: digest,
      changes: [],
      timestamp: DECIDED_AT,
    })
    const beforeBytes = objectStoreSnapshot(runDir)
    const before = structuredClone(aggregate)

    const returned = await applyDecisionsOnce(runDir, aggregate)

    expect(returned).toEqual(before)
    expect(objectStoreSnapshot(runDir)).toBe(beforeBytes)
    expect(aggregate).toEqual(before)
  })
})
