// Pure-logic pinning tests for the drift guards bcin8194Compat.e2e.test.mjs uses to
// decide whether a frozen run directory still exercises assertions that assume a
// legacy (v1/v2) shape, or has aged past them. Runs on every machine (no real
// BCIN-8194 copy needed) — synthetic temp dirs only.
import { describe, it, expect, afterEach } from 'vitest'
import { mkdtempSync, mkdirSync, writeFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

import { hasReconcilableProgressArtifact, manifestCarriesEnvBuildIdentity } from './helpers/frozenFixtureDrift.mjs'

describe('hasReconcilableProgressArtifact', () => {
  let dir

  afterEach(() => {
    if (dir) rmSync(dir, { recursive: true, force: true })
  })

  it('is true when a legacy test_progress.md file sits at the run root', () => {
    dir = mkdtempSync(join(tmpdir(), 'drift-legacy-'))
    writeFileSync(join(dir, 'test_progress.md'), '# progress\n')
    expect(hasReconcilableProgressArtifact(dir)).toBe(true)
  })

  it('is true when a canonical test_progress/ directory sits at the run root', () => {
    dir = mkdtempSync(join(tmpdir(), 'drift-canonical-'))
    mkdirSync(join(dir, 'test_progress'))
    expect(hasReconcilableProgressArtifact(dir)).toBe(true)
  })

  it('is false for a v3-shaped run whose only progress artifact is nested under .staging/ (readProgress never looks there)', () => {
    dir = mkdtempSync(join(tmpdir(), 'drift-v3-'))
    mkdirSync(join(dir, '.staging', 'test_progress'), { recursive: true })
    writeFileSync(join(dir, '.staging', 'test_progress', 'library-01.md'), '# shard\n')
    expect(hasReconcilableProgressArtifact(dir)).toBe(false)
  })

  it('is false when the run root has neither artifact', () => {
    dir = mkdtempSync(join(tmpdir(), 'drift-none-'))
    expect(hasReconcilableProgressArtifact(dir)).toBe(false)
  })

  it('is false (never throws) when the directory itself does not exist', () => {
    expect(hasReconcilableProgressArtifact(join(tmpdir(), 'drift-does-not-exist-really'))).toBe(false)
  })
})

describe('manifestCarriesEnvBuildIdentity', () => {
  let dir

  afterEach(() => {
    if (dir) rmSync(dir, { recursive: true, force: true })
  })

  it('is true when the frozen manifest has a top-level env_build_identity field', () => {
    dir = mkdtempSync(join(tmpdir(), 'drift-manifest-legacy-'))
    writeFileSync(join(dir, 'coverage_execution_manifest.json'), JSON.stringify({
      env_build_identity: { envs: { library: { users: [] } } },
    }))
    expect(manifestCarriesEnvBuildIdentity(dir)).toBe(true)
  })

  it('is false for a v3 execution-contract manifest (campaign-shaped, no env_build_identity — see manifestBuilder.mjs vs the v3 branch in generateCoverageExecutionManifest)', () => {
    dir = mkdtempSync(join(tmpdir(), 'drift-manifest-v3-'))
    writeFileSync(join(dir, 'coverage_execution_manifest.json'), JSON.stringify({
      coverage_contract_version: 3, feature_id: 'BCIN-8194', campaigns: [],
    }))
    expect(manifestCarriesEnvBuildIdentity(dir)).toBe(false)
  })

  it('is false (never throws) when the manifest file is absent', () => {
    dir = mkdtempSync(join(tmpdir(), 'drift-manifest-missing-'))
    expect(manifestCarriesEnvBuildIdentity(dir)).toBe(false)
  })
})
