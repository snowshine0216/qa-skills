import { describe, it, expect, beforeEach, afterEach } from 'vitest'
import { mkdtempSync, rmSync, mkdirSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { readSpineContractInputs } from '../../lib/spine/spineResolverInputs.mjs'
import { deriveSourceAccounting } from '../../lib/spine/spineCompletenessContract.mjs'

describe('readSpineContractInputs (I/O edge, RD-Q8 repo-relative pointers)', () => {
  let base
  beforeEach(() => { base = mkdtempSync(join(tmpdir(), 'p25-contract-')) })
  afterEach(() => { rmSync(base, { recursive: true, force: true }) })

  function seed(featureId, manifest) {
    const runDir = join(base, featureId)
    const dir = join(runDir, 'context', `sibling_plans_${featureId}`)
    mkdirSync(dir, { recursive: true })
    if (manifest) writeFileSync(join(dir, '_fetch.json'), JSON.stringify(manifest))
    return runDir
  }

  it('reads an empty sibling manifest, a used taxonomy backstop, and a not-applicable capability; pointers are repo-relative', async () => {
    const runDir = seed('BCIN-CT1', { outcome: 'empty', filter: [], selected: [], count: 0 })
    const { sourceInputs, taxonomyAxisValues, featureType } = await readSpineContractInputs({
      featureId: 'BCIN-CT1', runDir, decision: { feature_type: 'parity-port', capability_applicability: 'not-applicable' }, parityMapEntry: null,
      capabilityMatrixPaths: [], stanzas: [], dimensions: [],
    })
    expect(featureType).toBe('parity-port')
    expect(taxonomyAxisValues['data-type']).toContain('integer')
    expect(sourceInputs.taxonomy.readable).toBe(true)
    expect(sourceInputs.taxonomy.path).toBe('skills/qa-plan-orchestrator/references/interrogation-taxonomy.md')
    expect(sourceInputs.sibling.manifest.outcome).toBe('empty')
    expect(sourceInputs.sibling.manifestPath.endsWith('/context/sibling_plans_BCIN-CT1/_fetch.json')).toBe(true)
    expect(sourceInputs.capability.slug).toBe(null)

    // Composes with deriveSourceAccounting into a complete block.
    const sa = deriveSourceAccounting(sourceInputs)
    expect(sa.find((e) => e.source === 'sibling_plans').outcome).toBe('empty')
    expect(sa.find((e) => e.source === 'capability_matrix').outcome).toBe('not-applicable')
    expect(sa.find((e) => e.source === 'taxonomy_backstop').outcome).toBe('used')
  })

  // Gap 2: the not-applicable capability outcome above carries a gatedReason
  // from resolveCapabilitySlug — pin the exact "not required" phrasing so a
  // future regression can't collapse it back to the old generic "unmapped"
  // reason (the two are different facts: deliberately-off vs never-associated).
  it('a not-applicable decision surfaces resolveCapabilitySlug\'s gatedReason as the capability_matrix accounting reason', async () => {
    const runDir = seed('BCIN-CT7', null)
    const { sourceInputs } = await readSpineContractInputs({
      featureId: 'BCIN-CT7', runDir, decision: { feature_type: 'enhancement', capability_applicability: 'not-applicable' }, parityMapEntry: null,
      capabilityMatrixPaths: [], stanzas: [], dimensions: [],
    })
    expect(sourceInputs.capability.gatedReason).toMatch(/capability_applicability "not-applicable"/)
    expect(sourceInputs.capability.gatedReason).toMatch(/capability lane not required/)

    const sa = deriveSourceAccounting(sourceInputs)
    const capRow = sa.find((e) => e.source === 'capability_matrix')
    expect(capRow.outcome).toBe('not-applicable')
    expect(capRow.reason).toBe(sourceInputs.capability.gatedReason)

    // The shard path — not the deleted single-document parity-map.json.
    expect(capRow.evidence).toBe('skills/qa-plan-orchestrator/references/parity-map/BCIN-CT7.json')
  })

  it('treats an absent sibling manifest as manifest:null (-> not-applicable downstream)', async () => {
    const runDir = seed('BCIN-CT2', null)
    const { sourceInputs } = await readSpineContractInputs({
      featureId: 'BCIN-CT2', runDir, decision: {}, parityMapEntry: null, capabilityMatrixPaths: [], stanzas: [], dimensions: [],
    })
    expect(sourceInputs.sibling.manifest).toBe(null)
    // ENOENT (legitimately absent) carries NO manifestError — the P1-D
    // distinction only fires for a real read/parse failure (below).
    expect(sourceInputs.sibling.manifestError).toBeFalsy()
  })

  // Task 16 (spec §8): readSpineContractInputs also exposes the current
  // manifest's pure digest + selected-artifact absolute paths, for the
  // digest gate (siblingSpineGate.mjs) and the resolver prompt builder.
  it('exposes siblingManifestDigest + siblingSelectedArtifactPaths for a present manifest', async () => {
    const runDir = seed('BCIN-CT5', {
      schema_version: 2,
      selected: [{ page_id: '111', title: 'A', artifact_ids: ['111#page'] }],
      artifacts: [{ artifact_id: '111#page', kind: 'page-md', page_id: '111', status: 'usable', path: 'skills/qa-plan-orchestrator/output/x/111.page.md', byte_size: 1, sha256: 'a' }],
    })
    const out = await readSpineContractInputs({
      featureId: 'BCIN-CT5', runDir, decision: {}, parityMapEntry: null, capabilityMatrixPaths: [], stanzas: [], dimensions: [],
    })
    expect(typeof out.siblingManifestDigest).toBe('string')
    expect(out.siblingManifestDigest.length).toBeGreaterThan(0)
    expect(out.siblingSelectedArtifactPaths).toHaveLength(1)
    expect(out.siblingSelectedArtifactPaths[0].endsWith('skills/qa-plan-orchestrator/output/x/111.page.md')).toBe(true)
  })

  it('exposes null digest + empty selected paths when the manifest is absent', async () => {
    const runDir = seed('BCIN-CT6', null)
    const out = await readSpineContractInputs({
      featureId: 'BCIN-CT6', runDir, decision: {}, parityMapEntry: null, capabilityMatrixPaths: [], stanzas: [], dimensions: [],
    })
    expect(out.siblingManifestDigest).toBeNull()
    expect(out.siblingSelectedArtifactPaths).toEqual([])
  })

  // Ship-blocked fix round 1, P1-D (hunter): deriveSiblingAccounting +
  // readJsonOrNull merged ENOENT and read/parse errors to the SAME null, so a
  // genuinely-lost sibling manifest (e.g. EACCES, EISDIR, corrupted JSON) was
  // recorded as "not-applicable" (nothing to fetch) — indistinguishable from
  // the expected common case. ENOENT must stay `not-applicable`; any other
  // read/parse error must surface as `unreachable` with a reason.
  it('distinguishes a real read error (non-ENOENT) from ENOENT — sourceInputs.sibling carries a manifestError, not silently null (P1-D)', async () => {
    const runDir = seed('BCIN-CT3', null)
    // A directory sitting where _fetch.json should be a file forces a non-ENOENT
    // read error (EISDIR) without needing filesystem permissions.
    mkdirSync(join(runDir, 'context', 'sibling_plans_BCIN-CT3', '_fetch.json'))
    const { sourceInputs } = await readSpineContractInputs({
      featureId: 'BCIN-CT3', runDir, decision: {}, parityMapEntry: null, capabilityMatrixPaths: [], stanzas: [], dimensions: [],
    })
    expect(sourceInputs.sibling.manifest).toBe(null)
    expect(sourceInputs.sibling.manifestError).toBeTruthy()

    const sa = deriveSourceAccounting(sourceInputs)
    const sib = sa.find((e) => e.source === 'sibling_plans')
    expect(sib.outcome).toBe('unreachable')
    expect(sib.reason).toBeTruthy()
  })

  it('distinguishes malformed JSON (a parse error, non-ENOENT) the same way (P1-D)', async () => {
    const runDir = seed('BCIN-CT4', null)
    writeFileSync(join(runDir, 'context', 'sibling_plans_BCIN-CT4', '_fetch.json'), '{ not valid json')
    const { sourceInputs } = await readSpineContractInputs({
      featureId: 'BCIN-CT4', runDir, decision: {}, parityMapEntry: null, capabilityMatrixPaths: [], stanzas: [], dimensions: [],
    })
    expect(sourceInputs.sibling.manifest).toBe(null)
    expect(sourceInputs.sibling.manifestError).toBeTruthy()

    const sa = deriveSourceAccounting(sourceInputs)
    expect(sa.find((e) => e.source === 'sibling_plans').outcome).toBe('unreachable')
  })
})
