import { describe, it, expect, afterEach } from 'vitest'
import { mkdtempSync, rmSync, existsSync, readFileSync, writeFileSync, mkdirSync } from 'node:fs'
import { mkdir, writeFile } from 'node:fs/promises'
import { createHash } from 'node:crypto'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import {
  readCurrentSiblingManifestState,
  decideSiblingSpineGate,
  resolveSiblingSpine,
  SIBLING_RANKER_VERSION,
} from '../../lib/spine/siblingSpineGate.mjs'

const tempDirs = []
function makeTempDir() {
  const dir = mkdtempSync(join(tmpdir(), 'sibling-spine-gate-'))
  tempDirs.push(dir)
  return dir
}
afterEach(() => {
  while (tempDirs.length > 0) rmSync(tempDirs.pop(), { recursive: true, force: true })
})

function sha256(content) {
  return createHash('sha256').update(content).digest('hex')
}

// Real files under a real temp "repo root" so validateSiblingManifest (called
// internally by readCurrentSiblingManifestState) exercises its actual
// fs.realpath + hash checks. Mirrors scripts/test/sibling/manifest.test.mjs's
// makeGeneration helper. Returns the published manifest + the abs _fetch.json
// path it was written to.
async function seedValidManifest({ repoRoot, runDir, featureId, generationId = 'gen-1' }) {
  const generationPathRel = `output/qa-plan-orchestrator/${featureId}/context/sibling_plans_${featureId}/generations/hash1/${generationId}`
  const generationDirAbs = join(repoRoot, generationPathRel)
  await mkdir(generationDirAbs, { recursive: true })
  const content = '# Sibling A\nSome content.\n'
  const artifactPath = `${generationPathRel}/111.page.md`
  await writeFile(join(repoRoot, artifactPath), content, 'utf8')

  const manifest = {
    schema_version: 2,
    generation_id: generationId,
    generation_path: generationPathRel,
    created_at: '2026-07-15T00:00:00.000Z',
    index_page_id: '4895441192',
    outcome: 'used',
    profile_hash: 'profilehash1',
    ranker_version: SIBLING_RANKER_VERSION,
    ranker_config_hash: 'rankerconfighash1',
    degraded: false,
    selected: [{ page_id: '111', title: 'Sibling A', stage1_score: 1, stage2_score: 1, score_reasons: [], artifact_ids: ['111#page'] }],
    rejected: [],
    artifacts: [{ artifact_id: '111#page', kind: 'page-md', page_id: '111', status: 'usable', path: artifactPath, byte_size: Buffer.byteLength(content), sha256: sha256(content), source_token: 'sibling:111#page' }],
    failures: [],
    count: 1,
    usable_artifact_count: 1,
  }
  const manifestDir = join(runDir, 'context', `sibling_plans_${featureId}`)
  mkdirSync(manifestDir, { recursive: true })
  const manifestPathAbs = join(manifestDir, '_fetch.json')
  writeFileSync(manifestPathAbs, JSON.stringify(manifest))
  return { manifest, manifestPathAbs }
}

function withEnvOverride(overrides, fn) {
  const previous = {}
  for (const [k, v] of Object.entries(overrides)) {
    previous[k] = process.env[k]
    if (v === undefined) delete process.env[k]
    else process.env[k] = String(v)
  }
  return Promise.resolve(fn()).finally(() => {
    for (const [k, v] of Object.entries(previous)) {
      if (v === undefined) delete process.env[k]
      else process.env[k] = v
    }
  })
}

describe('readCurrentSiblingManifestState', () => {
  it('reports absent for a non-existent _fetch.json', async () => {
    const repoRoot = makeTempDir()
    const runDir = join(repoRoot, 'run')
    mkdirSync(runDir, { recursive: true })
    const state = await readCurrentSiblingManifestState({ featureId: 'BCIN-X1', runDir, repoRoot })
    expect(state.status).toBe('absent')
    expect(state.manifest).toBeNull()
    expect(state.digest).toBeNull()
  })

  it('reports legacy for a pre-Wave-F2 v1-shaped manifest (no schema_version 2), never invalid', async () => {
    const repoRoot = makeTempDir()
    const runDir = join(repoRoot, 'run')
    const dir = join(runDir, 'context', 'sibling_plans_BCIN-X2')
    mkdirSync(dir, { recursive: true })
    writeFileSync(join(dir, '_fetch.json'), JSON.stringify({ outcome: 'empty', filter: [], selected: [], count: 0 }))
    const state = await readCurrentSiblingManifestState({ featureId: 'BCIN-X2', runDir, repoRoot })
    expect(state.status).toBe('legacy')
    expect(state.manifest.outcome).toBe('empty')
    expect(state.digest).toBeNull()
  })

  it('reports error for malformed JSON', async () => {
    const repoRoot = makeTempDir()
    const runDir = join(repoRoot, 'run')
    const dir = join(runDir, 'context', 'sibling_plans_BCIN-X3')
    mkdirSync(dir, { recursive: true })
    writeFileSync(join(dir, '_fetch.json'), '{ not valid json')
    const state = await readCurrentSiblingManifestState({ featureId: 'BCIN-X3', runDir, repoRoot })
    expect(state.status).toBe('error')
    expect(state.errors[0]).toMatch(/not valid JSON/)
  })

  it('reports invalid for a structurally-broken schema_version 2 manifest (tampered/missing artifact)', async () => {
    const repoRoot = makeTempDir()
    const runDir = join(repoRoot, 'run')
    const dir = join(runDir, 'context', 'sibling_plans_BCIN-X4')
    mkdirSync(dir, { recursive: true })
    writeFileSync(join(dir, '_fetch.json'), JSON.stringify({
      schema_version: 2, generation_path: 'nonexistent/path', selected: [], artifacts: [], rejected: [], failures: [], count: 0, usable_artifact_count: 0,
    }))
    const state = await readCurrentSiblingManifestState({ featureId: 'BCIN-X4', runDir, repoRoot })
    expect(state.status).toBe('invalid')
    expect(state.errors.length).toBeGreaterThan(0)
  })

  it('reports ok with a stable digest for a real, valid schema_version 2 manifest', async () => {
    const repoRoot = makeTempDir()
    const runDir = join(repoRoot, 'run')
    mkdirSync(runDir, { recursive: true })
    await seedValidManifest({ repoRoot, runDir, featureId: 'BCIN-X5' })
    const state = await readCurrentSiblingManifestState({ featureId: 'BCIN-X5', runDir, repoRoot })
    expect(state.status).toBe('ok')
    expect(typeof state.digest).toBe('string')
    expect(state.digest.length).toBeGreaterThan(0)
  })
})

describe('decideSiblingSpineGate', () => {
  const okState = { status: 'ok', manifest: {}, digest: 'abc123', errors: [] }

  it('reuses when the spine digest matches (prefixed) the current manifest digest', () => {
    expect(decideSiblingSpineGate({ spine: { spine_contract_version: 2, sibling_manifest_digest: 'sha256:abc123' }, manifestState: okState })).toBe('reuse')
  })

  it('resolves when the digest differs', () => {
    expect(decideSiblingSpineGate({ spine: { spine_contract_version: 2, sibling_manifest_digest: 'sha256:old' }, manifestState: okState })).toBe('resolve')
  })

  it('resolves when a post-v2 spine has no digest at all but the manifest is ok', () => {
    expect(decideSiblingSpineGate({ spine: { spine_contract_version: 2 }, manifestState: okState })).toBe('resolve')
  })

  it('grandfathers a pre-v2 spine even when the manifest is ok', () => {
    expect(decideSiblingSpineGate({ spine: { dimensions: [] }, manifestState: okState })).toBe('grandfather')
  })

  it('grandfathers a post-v2 spine when the manifest is absent (nothing to gate against)', () => {
    const absent = { status: 'absent', manifest: null, digest: null, errors: [] }
    expect(decideSiblingSpineGate({ spine: { spine_contract_version: 2 }, manifestState: absent })).toBe('grandfather')
  })

  it('grandfathers a post-v2 spine when the manifest is legacy (pre-Wave-F2 shape)', () => {
    const legacy = { status: 'legacy', manifest: { outcome: 'empty' }, digest: null, errors: [] }
    expect(decideSiblingSpineGate({ spine: { spine_contract_version: 2 }, manifestState: legacy })).toBe('grandfather')
  })

  it('overrides grandfathering on an explicit force refresh', () => {
    const absent = { status: 'absent', manifest: null, digest: null, errors: [] }
    expect(decideSiblingSpineGate({ spine: { dimensions: [] }, manifestState: absent, force: true })).toBe('resolve')
  })

  it('overrides grandfathering on an explicit refine re-entry', () => {
    const absent = { status: 'absent', manifest: null, digest: null, errors: [] }
    expect(decideSiblingSpineGate({ spine: { dimensions: [] }, manifestState: absent, refine: true })).toBe('resolve')
  })

  it('fails before dispatch when the current manifest is invalid (structurally broken)', () => {
    const invalid = { status: 'invalid', manifest: {}, digest: null, errors: ['broken'] }
    expect(decideSiblingSpineGate({ spine: { spine_contract_version: 2, sibling_manifest_digest: 'sha256:abc' }, manifestState: invalid })).toBe('fail')
  })

  it('fails before dispatch when the current manifest read errored (malformed JSON)', () => {
    const errored = { status: 'error', manifest: null, digest: null, errors: ['not valid JSON'] }
    expect(decideSiblingSpineGate({ spine: { dimensions: [] }, manifestState: errored })).toBe('fail')
  })
})

describe('resolveSiblingSpine', () => {
  const routing = { feature_type: 'enhancement' }

  it('reuse: returns the spine unchanged, never dispatches', async () => {
    const repoRoot = makeTempDir()
    const runDir = join(repoRoot, 'run')
    mkdirSync(runDir, { recursive: true })
    const { manifest } = await seedValidManifest({ repoRoot, runDir, featureId: 'BCIN-R1' })
    const manifestState = await readCurrentSiblingManifestState({ featureId: 'BCIN-R1', runDir, repoRoot })
    const spine = { spine_contract_version: 2, sibling_manifest_digest: `sha256:${manifestState.digest}`, dimensions: [] }

    const out = await resolveSiblingSpine({ featureId: 'BCIN-R1', runDir, routing, capabilityMatrixPaths: [], spine, manifestState, env: {} })
    expect(out).toBe(spine)
    expect(existsSync(join(runDir, 'coverage_spine_resolution_attempts'))).toBe(false)
    void manifest
  })

  it('grandfather: returns the spine unchanged, never dispatches (no manifest at all)', async () => {
    const repoRoot = makeTempDir()
    const runDir = join(repoRoot, 'run')
    mkdirSync(runDir, { recursive: true })
    const manifestState = await readCurrentSiblingManifestState({ featureId: 'BCIN-R2', runDir, repoRoot })
    const spine = { spine_contract_version: 2, dimensions: [] }

    const out = await resolveSiblingSpine({ featureId: 'BCIN-R2', runDir, routing, capabilityMatrixPaths: [], spine, manifestState, env: {} })
    expect(out).toBe(spine)
    expect(existsSync(join(runDir, 'coverage_spine_resolution_attempts'))).toBe(false)
  })

  it('fail: throws before dispatch and never touches coverage_spine.json', async () => {
    const repoRoot = makeTempDir()
    const runDir = join(repoRoot, 'run')
    const dir = join(runDir, 'context', 'sibling_plans_BCIN-R3')
    mkdirSync(dir, { recursive: true })
    writeFileSync(join(dir, '_fetch.json'), '{ not valid json')
    const manifestState = await readCurrentSiblingManifestState({ featureId: 'BCIN-R3', runDir, repoRoot })
    const spine = { spine_contract_version: 2, dimensions: [] }

    await expect(resolveSiblingSpine({ featureId: 'BCIN-R3', runDir, routing, capabilityMatrixPaths: [], spine, manifestState, env: {} }))
      .rejects.toThrow(/PHASE_2_5_SIBLING_MANIFEST_MALFORMED/)
    expect(existsSync(join(runDir, 'coverage_spine.json'))).toBe(false)
    expect(existsSync(join(runDir, 'coverage_spine_resolution_attempts'))).toBe(false)
  })

  it('resolve (success): dispatches to an attempt file, validates provenance, injects orchestrator-owned fields', async () => {
    const repoRoot = makeTempDir()
    const runDir = join(repoRoot, 'run')
    mkdirSync(runDir, { recursive: true })
    await seedValidManifest({ repoRoot, runDir, featureId: 'BCIN-R4', generationId: 'gen-1' })
    const manifestState = await readCurrentSiblingManifestState({ featureId: 'BCIN-R4', runDir, repoRoot })
    const spine = { spine_contract_version: 2, sibling_manifest_digest: 'sha256:stale-digest', dimensions: [] }

    const attemptId = 'fixed-attempt-1'
    const attemptPath = join(runDir, 'coverage_spine_resolution_attempts', 'gen-1', `${attemptId}.json`)
    mkdirSync(join(runDir, 'coverage_spine_resolution_attempts', 'gen-1'), { recursive: true })
    writeFileSync(attemptPath, JSON.stringify({
      feature_key: 'BCIN-R4',
      dimensions: [{ id: 'd1', values: ['a'], source: 'sibling:111#page (sibling plan)' }],
      platform_matrix: [],
    }))

    await withEnvOverride({ SPAWN_BRIDGE: 'orchestrator' }, async () => {
      const out = await resolveSiblingSpine({
        featureId: 'BCIN-R4', runDir, routing, capabilityMatrixPaths: [], spine, manifestState, env: {},
        attemptIdFactory: () => attemptId,
      })
      expect(out.dimensions).toEqual([{ id: 'd1', values: ['a'], source: 'sibling:111#page (sibling plan)' }])
      expect(out.sibling_manifest_digest).toBe(`sha256:${manifestState.digest}`)
      expect(out.sibling_ranker_version).toBe(SIBLING_RANKER_VERSION)
    })
    // coverage_spine.json itself is never touched by resolveSiblingSpine.
    expect(existsSync(join(runDir, 'coverage_spine.json'))).toBe(false)
  })

  it('resolve (invalid provenance): renames the attempt to .invalid.json, records errors, throws, never touches coverage_spine.json', async () => {
    const repoRoot = makeTempDir()
    const runDir = join(repoRoot, 'run')
    mkdirSync(runDir, { recursive: true })
    await seedValidManifest({ repoRoot, runDir, featureId: 'BCIN-R5', generationId: 'gen-1' })
    const manifestState = await readCurrentSiblingManifestState({ featureId: 'BCIN-R5', runDir, repoRoot })
    // A prior valid spine already exists on disk — it must survive untouched.
    writeFileSync(join(runDir, 'coverage_spine.json'), JSON.stringify({ feature_key: 'BCIN-R5', dimensions: [], previously: 'valid' }))
    const spine = { spine_contract_version: 2, sibling_manifest_digest: 'sha256:stale-digest', dimensions: [] }

    const attemptId = 'fixed-attempt-2'
    const attemptPath = join(runDir, 'coverage_spine_resolution_attempts', 'gen-1', `${attemptId}.json`)
    mkdirSync(join(runDir, 'coverage_spine_resolution_attempts', 'gen-1'), { recursive: true })
    writeFileSync(attemptPath, JSON.stringify({
      feature_key: 'BCIN-R5',
      dimensions: [{ id: 'd1', values: ['a'], source: 'sibling:999999#page (unknown page)' }],
      platform_matrix: [],
    }))

    await withEnvOverride({ SPAWN_BRIDGE: 'orchestrator' }, async () => {
      await expect(resolveSiblingSpine({
        featureId: 'BCIN-R5', runDir, routing, capabilityMatrixPaths: [], spine, manifestState, env: {},
        attemptIdFactory: () => attemptId,
      })).rejects.toThrow(/PHASE_2_5_SIBLING_ATTEMPT_INVALID/)
    })

    expect(existsSync(attemptPath)).toBe(false)
    const invalidPath = join(runDir, 'coverage_spine_resolution_attempts', 'gen-1', `${attemptId}.invalid.json`)
    expect(existsSync(invalidPath)).toBe(true)
    const errorsPath = join(runDir, 'coverage_spine_resolution_attempts', 'gen-1', `${attemptId}.invalid.errors.json`)
    const errors = JSON.parse(readFileSync(errorsPath, 'utf8')).errors
    expect(errors[0].reason).toMatch(/unknown|rejected|failed/)

    // Old spine preserved byte-for-byte.
    const preserved = JSON.parse(readFileSync(join(runDir, 'coverage_spine.json'), 'utf8'))
    expect(preserved.previously).toBe('valid')
  })

  it('resolve (malformed attempt JSON): renames to .invalid.json and throws', async () => {
    const repoRoot = makeTempDir()
    const runDir = join(repoRoot, 'run')
    mkdirSync(runDir, { recursive: true })
    await seedValidManifest({ repoRoot, runDir, featureId: 'BCIN-R6', generationId: 'gen-1' })
    const manifestState = await readCurrentSiblingManifestState({ featureId: 'BCIN-R6', runDir, repoRoot })
    const spine = { spine_contract_version: 2, sibling_manifest_digest: 'sha256:stale-digest', dimensions: [] }

    const attemptId = 'fixed-attempt-3'
    const attemptPath = join(runDir, 'coverage_spine_resolution_attempts', 'gen-1', `${attemptId}.json`)
    mkdirSync(join(runDir, 'coverage_spine_resolution_attempts', 'gen-1'), { recursive: true })
    writeFileSync(attemptPath, '{ not valid json')

    await withEnvOverride({ SPAWN_BRIDGE: 'orchestrator' }, async () => {
      await expect(resolveSiblingSpine({
        featureId: 'BCIN-R6', runDir, routing, capabilityMatrixPaths: [], spine, manifestState, env: {},
        attemptIdFactory: () => attemptId,
      })).rejects.toThrow(/PHASE_2_5_SIBLING_ATTEMPT_INVALID/)
    })
    expect(existsSync(join(runDir, 'coverage_spine_resolution_attempts', 'gen-1', `${attemptId}.invalid.json`))).toBe(true)
  })
})
