import { describe, expect, it } from 'vitest'
import { resolveExecutionContract } from '../executionContract.mjs'

describe('resolveExecutionContract', () => {
  it('makes an explicit v3 manifest the authoritative dashboard contract', () => {
    expect(resolveExecutionContract({
      coverageManifest: { coverage_contract_version: 3 },
      sourcePath: '/runs/r/coverage_execution_manifest.json',
      scannedFiles: [],
    })).toEqual({
      version: 3,
      label: 'v3',
      status: 'valid',
      source: '/runs/r/coverage_execution_manifest.json',
      contradictions: [],
    })
  })

  it('fails closed when v3 evidence includes an on-disk v2 progress artifact', () => {
    expect(resolveExecutionContract({
      coverageManifest: { coverage_contract_version: 3 },
      sourcePath: '/runs/r/coverage_execution_manifest.json',
      scannedFiles: [{ rel_path: 'test_progress.md' }],
    })).toMatchObject({
      version: 3,
      label: 'v3',
      status: 'invalid_mixed',
      contradictions: ['test_progress.md is a v2 artifact but the manifest declares v3'],
    })
  })
})
