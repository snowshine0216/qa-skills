import { describe, expect, it } from 'vitest'
import { verifyErrorAnalysisEvidence } from '../verifyErrorAnalysisRun.mjs'

const historical = {
  annotations: {
    totals: { total: 6 },
    by_target: { phase: Array.from({ length: 6 }, (_, index) => ({ storage_path: '/output/.annotations/run.jsonl', storage_line: index + 1 })) },
  },
  detail: {
    execution_contract: { version: 3, status: 'valid' },
    phases: [{ stage: 'dependency_classification', attempts: [{ opened_at: 'a', ended_at: 'b', llm_calls: [{ model: 'sonnet', prompt_path: '/p', manifest_path: '/m', output_path: '/o' }], artifacts: [
      { direction: 'out', present: true, path: '/run/objects_to_create/manifest.json' },
      { direction: 'out', present: true, path: '/run/objects_to_create/metadata.json' },
      { direction: 'out', present: true, path: '/run/objects_to_create/shards/objects-01.json' },
    ] }] }],
  },
}

const fresh = {
  annotations: { totals: { total: 0 }, by_target: {} },
  detail: {
    execution_contract: { version: 3, status: 'valid' },
    run: { status: 'finalized' },
    runtime_evidence: {
      browser_connectivity: { mode: 'proxy', reached_origin: 'https://tec-l-9.example', configured_proxy: 'http://proxy', used_proxy: 'http://proxy' },
      inventory_reuse: { status: 'valid', store_path: '/repo/environments/tec-l-9/inventory', metadata_sha256: 'a'.repeat(64) },
      lane_accounts: { mode: 'parallel', effective_lane_count: 2, assignments: [{ username: 'a' }, { username: 'b' }] },
    },
    phases: [],
  },
}

describe('error-analysis acceptance evidence', () => {
  it('accepts explicit v3, canonical shards, physical annotations, proxy, inventory, and distinct parallel lanes', () => {
    expect(verifyErrorAnalysisEvidence({ historical, fresh, expectedOrigin: 'https://tec-l-9.example' })).toEqual([])
  })

  it('rejects mixed/legacy evidence and account reuse', () => {
    const bad = structuredClone(fresh)
    bad.detail.execution_contract.status = 'invalid_mixed'
    bad.detail.runtime_evidence.lane_accounts.assignments[1].username = 'a'
    expect(verifyErrorAnalysisEvidence({ historical, fresh: bad, expectedOrigin: 'https://tec-l-9.example' }).join('\n'))
      .toMatch(/contract.*valid|distinct inventory accounts/i)
  })
})
