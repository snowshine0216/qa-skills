// Task 5 (docs/2026-07-17-capability-evidence-acquisition/plan.md): the
// operator-CONFIRMATION half of capability discovery. A declaration that
// adds `capability_matrix=<slug>` (featureTypeRouting.mjs's new reserved
// field) to an already-complete `required` decision is the ONLY way a
// capabilityDiscovery.mjs PROPOSAL becomes a binding — routed through
// parityMapStore.associateCapabilityArticle (the "ONLY association writer"),
// never written any other way. This suite pins that:
//   - absent/inapplicable declarations are a silent no-op (overwhelmingly
//     common case, regression-pinned first)
//   - a fresh confirming declaration associates AND is immediately usable
//     (capabilityMatrixPaths/capabilitySlug) within the SAME resolution —
//     no second halt/resume cycle needed
//   - a non-required decision (e.g. net-new's default) never associates
//     even if capability_matrix rides along in the string
//   - a self-heal / map-sourced resolution (no fresh declaration text) never
//     invents an association
import { describe, it, expect, beforeEach, afterEach } from 'vitest'
import { mkdtempSync, rmSync, mkdirSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { resolveDecisionContext } from '../../lib/featureRouting/decisionContext.mjs'
import { readParityShard } from '../../lib/capability/parityMapStore.mjs'
import { hashCapabilityReference } from '../../lib/featureRouting/featureTypeRouting.mjs'

let dir
beforeEach(() => { dir = mkdtempSync(join(tmpdir(), 'decision-context-')) })
afterEach(() => { rmSync(dir, { recursive: true, force: true }) })

function mapDirFor() { return join(dir, 'map') }
function knowledgeDirFor() { return join(dir, 'knowledge') }

function writeArticle(slug) {
  const domainDir = join(knowledgeDirFor(), 'domain')
  mkdirSync(domainDir, { recursive: true })
  writeFileSync(join(domainDir, `${slug}.md`), [
    '---',
    'title: Fixture',
    'type: domain',
    'tags: [capability-matrix, fixture]',
    'status: draft',
    '---',
    '',
    'body',
  ].join('\n'))
}

const FEATURE_ID = 'BCIN-DC-1'
const REFERENCE = 'Report Editor sorting'
const SLUG = 'capability-matrix-report-editor-sort'

describe('resolveDecisionContext — capability_matrix confirmation (Task 5)', () => {
  it('a declaration with no capability_matrix leaves the shard unassociated (regression pin)', async () => {
    const env = { FQPO_PARITY_MAP_DIR: mapDirFor(), KNOWLEDGE_DIR: knowledgeDirFor() }
    const declaration = `feature_type=parity-port legacy_reference=${REFERENCE} capability_applicability=required`
    const result = await resolveDecisionContext({ featureId: FEATURE_ID, declaration, env })
    expect(result.ok).toBe(true)
    expect(result.mapEntry.capability_matrix).toBeUndefined()
    expect(result.capabilityMatrixPaths).toEqual([])
  })

  it('a declared capability_matrix associates the article via the ONE association writer, immediately usable within the SAME resolution', async () => {
    writeArticle(SLUG)
    const env = { FQPO_PARITY_MAP_DIR: mapDirFor(), KNOWLEDGE_DIR: knowledgeDirFor() }
    const declaration = `feature_type=parity-port legacy_reference=${REFERENCE} capability_applicability=required capability_matrix=${SLUG}`
    const result = await resolveDecisionContext({ featureId: FEATURE_ID, declaration, env })

    expect(result.ok).toBe(true)
    expect(result.mapEntry.capability_matrix).toBe(SLUG)
    // hashCapabilityReference normalizes internally (featureTypeRouting.mjs) —
    // no wrapping normalizeReference call, which would misstate the contract
    // in the very test documenting it.
    expect(result.mapEntry.capability_reference_hash).toBe(hashCapabilityReference(REFERENCE))
    expect(result.capabilitySlug).toBe(SLUG)
    expect(result.capabilityMatrixPaths).toEqual([join(knowledgeDirFor(), 'domain', `${SLUG}.md`)])

    const onDisk = await readParityShard(mapDirFor(), FEATURE_ID)
    expect(onDisk.capability_matrix).toBe(SLUG)
    expect(onDisk.capability_reference_hash).toBe(hashCapabilityReference(REFERENCE))
  })

  it('a declared capability_matrix is IGNORED when applicability resolves to not-applicable (net-new default)', async () => {
    const env = { FQPO_PARITY_MAP_DIR: mapDirFor(), KNOWLEDGE_DIR: knowledgeDirFor() }
    const declaration = `feature_type=net-new capability_matrix=${SLUG}`
    const result = await resolveDecisionContext({ featureId: FEATURE_ID, declaration, env })
    expect(result.ok).toBe(true)
    expect(result.mapEntry?.capability_matrix).toBeUndefined()
  })

  it('a self-healed / map-sourced resolution (no fresh declaration text) never invents an association', async () => {
    const env = { FQPO_PARITY_MAP_DIR: mapDirFor(), KNOWLEDGE_DIR: knowledgeDirFor() }
    await resolveDecisionContext({
      featureId: FEATURE_ID,
      declaration: `feature_type=parity-port legacy_reference=${REFERENCE} capability_applicability=required`,
      env,
    })
    // Second run: the operator supplies NO declaration at all — the shard's
    // persisted decision resolves the run instead ('parity-map' source).
    const result = await resolveDecisionContext({ featureId: FEATURE_ID, declaration: '', env })
    expect(result.ok).toBe(true)
    expect(result.decision.source).toBe('parity-map')
    expect(result.mapEntry.capability_matrix).toBeUndefined()
  })

  it('an association failure (unsafe slug caught upstream by the declaration parser) never reaches this function — parseInvocationDeclaration throws first', async () => {
    const env = { FQPO_PARITY_MAP_DIR: mapDirFor(), KNOWLEDGE_DIR: knowledgeDirFor() }
    const declaration = `feature_type=parity-port legacy_reference=${REFERENCE} capability_applicability=required capability_matrix=NOT-SAFE`
    await expect(resolveDecisionContext({ featureId: FEATURE_ID, declaration, env })).rejects.toThrow(/T0_DECLARATION_UNPARSEABLE/)
  })
})

// Round 2, Important 1: the rejection half. Without persistence, rejecting a
// proposal would only survive the current process and every --resume would
// re-halt — the livelock would have moved, not been fixed. These pin that the
// rejection reaches the shard and round-trips through a map-sourced run.
describe('resolveDecisionContext — capability_matrix_rejected persistence (Task 5 round 2)', () => {
  it('a declared rejection persists to the shard, bound to the decided reference, and binds NO article', async () => {
    const env = { FQPO_PARITY_MAP_DIR: mapDirFor(), KNOWLEDGE_DIR: knowledgeDirFor() }
    const declaration = `feature_type=parity-port legacy_reference=${REFERENCE} capability_applicability=required capability_matrix_rejected=${SLUG}`
    const result = await resolveDecisionContext({ featureId: FEATURE_ID, declaration, env })

    expect(result.ok).toBe(true)
    expect(result.mapEntry.capability_discovery_rejections).toEqual([
      { slug: SLUG, reference_hash: hashCapabilityReference(REFERENCE) },
    ])
    // The whole point: rejection must not bind or fabricate a hash.
    expect(result.mapEntry.capability_matrix).toBeUndefined()
    expect(result.mapEntry.capability_reference_hash).toBeUndefined()
    // ...and the decision itself stays untouched and still `required`.
    expect(result.decision.capability_applicability).toBe('required')
    expect(result.decision.legacy_reference).toBe(REFERENCE)

    const onDisk = await readParityShard(mapDirFor(), FEATURE_ID)
    expect(onDisk.capability_discovery_rejections).toHaveLength(1)
  })

  it('the rejection ROUND-TRIPS: a later run with no declaration at all still carries it (no re-halt on --resume)', async () => {
    const env = { FQPO_PARITY_MAP_DIR: mapDirFor(), KNOWLEDGE_DIR: knowledgeDirFor() }
    await resolveDecisionContext({
      featureId: FEATURE_ID,
      declaration: `feature_type=parity-port legacy_reference=${REFERENCE} capability_applicability=required capability_matrix_rejected=${SLUG}`,
      env,
    })
    const resumed = await resolveDecisionContext({ featureId: FEATURE_ID, declaration: '', env })
    expect(resumed.decision.source).toBe('parity-map')
    expect(resumed.mapEntry.capability_discovery_rejections).toEqual([
      { slug: SLUG, reference_hash: hashCapabilityReference(REFERENCE) },
    ])
  })

  it('a rejection recorded for reference A does not survive an A->B correction as a suppression for B', async () => {
    const env = { FQPO_PARITY_MAP_DIR: mapDirFor(), KNOWLEDGE_DIR: knowledgeDirFor() }
    await resolveDecisionContext({
      featureId: FEATURE_ID,
      declaration: `feature_type=parity-port legacy_reference=${REFERENCE} capability_applicability=required capability_matrix_rejected=${SLUG}`,
      env,
    })
    const corrected = await resolveDecisionContext({
      featureId: FEATURE_ID,
      declaration: 'feature_type=parity-port legacy_reference=A Totally Different Surface capability_applicability=required',
      env,
    })
    // The row is RETAINED (ADR 0019 additive merge) but is bound to A's hash,
    // so it is inert for B — capabilityDiscovery.rejectedSlugsFor filters on
    // an exact hash match, which is what makes the correction re-ask.
    const rows = corrected.mapEntry.capability_discovery_rejections
    expect(rows).toHaveLength(1)
    expect(rows[0].reference_hash).toBe(hashCapabilityReference(REFERENCE))
    expect(rows[0].reference_hash).not.toBe(hashCapabilityReference('A Totally Different Surface'))
  })

  it('a rejection is ignored when the decision is not `required` (nothing to research, nothing to reject)', async () => {
    const env = { FQPO_PARITY_MAP_DIR: mapDirFor(), KNOWLEDGE_DIR: knowledgeDirFor() }
    const result = await resolveDecisionContext({
      featureId: FEATURE_ID,
      declaration: `feature_type=net-new capability_matrix_rejected=${SLUG}`,
      env,
    })
    expect(result.ok).toBe(true)
    expect(result.mapEntry?.capability_discovery_rejections).toBeUndefined()
  })
})
