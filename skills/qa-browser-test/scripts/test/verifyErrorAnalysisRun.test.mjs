import { describe, expect, it } from 'vitest'
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { verifyErrorAnalysisEvidence } from '../verifyErrorAnalysisRun.mjs'
import { credentialExposure } from '../lib/verification/errorAnalysisEvidenceIo.mjs'

const annotationPath = '/output/.annotations/qa-browser-test/BCIN-8194/run.jsonl'
const objectManifest = { shards: { '/strategy_objects': [{ file: 'objects-01.json' }] } }

const historical = {
  annotations: {
    totals: { total: 6 },
    by_target: { phase: Array.from({ length: 6 }, (_, index) => ({ storage_path: annotationPath, storage_line: index + 1 })) },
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
      browser_connectivity: {
        mode: 'proxy', reached_origin: 'https://tec-l-9.example', configured_proxy: 'http://proxy', used_proxy: 'http://proxy',
        direct_probe: { ok: false }, proxy_probe: { ok: true },
      },
      inventory_reuse: {
        status: 'valid', store_path: '/repo/environments/tec-l-9/inventory', metadata_sha256: 'a'.repeat(64),
        selected: [{ name: 'Reusable Dashboard', object_type: 'dashboard', decision: 'reuse' }],
      },
      lane_accounts: { mode: 'parallel', effective_lane_count: 2, assignments: [{ username: 'a' }, { username: 'b' }] },
    },
    phases: [{ stage: 'dependency_classification', attempts: [{ artifacts: [
      { direction: 'out', present: true, path: '/run/objects_to_create/manifest.json' },
      { direction: 'out', present: true, path: '/run/objects_to_create/metadata.json' },
      { direction: 'out', present: true, path: '/run/objects_to_create/shards/objects-01.json' },
    ] }] }],
  },
}

const evidence = {
  historical: { expectedAnnotationPath: annotationPath, objectManifest, integrity: { ok: true, mismatches: [] } },
  fresh: {
    objectManifest,
    creatorLabels: [],
    laneAuth: { mode: 'parallel', lanes: [{ user: 'a', status: 'authed' }, { user: 'b', status: 'authed' }] },
    batch: { parallel: true, lane_count: 2, requests: [{ lane_session: 'w1' }, { lane_session: 'w2' }] },
    png: { mime: 'image/png', signatureMatches: true, viewerPresent: true },
    credentialExposure: [],
  },
}

describe('error-analysis acceptance evidence', () => {
  it('accepts explicit v3, canonical shards, physical annotations, proxy, inventory, and distinct parallel lanes', () => {
    expect(verifyErrorAnalysisEvidence({ historical, fresh, evidence, expectedOrigin: 'https://tec-l-9.example' })).toEqual([])
  })

  it('rejects mixed/legacy evidence and account reuse', () => {
    const bad = structuredClone(fresh)
    bad.detail.execution_contract.status = 'invalid_mixed'
    bad.detail.runtime_evidence.lane_accounts.assignments[1].username = 'a'
    expect(verifyErrorAnalysisEvidence({ historical, fresh: bad, evidence, expectedOrigin: 'https://tec-l-9.example' }).join('\n'))
      .toMatch(/contract.*valid|distinct inventory accounts/i)
  })

  it('rejects empty object reuse, creator dispatch, unauthenticated lanes, weak PNG proof, and hash drift', () => {
    const bad = structuredClone(fresh)
    bad.detail.runtime_evidence.inventory_reuse.selected = []
    const badEvidence = structuredClone(evidence)
    badEvidence.historical.integrity = { ok: false, mismatches: [{ path: '/changed' }] }
    badEvidence.fresh.creatorLabels = ['create-object-1-Reusable Dashboard']
    badEvidence.fresh.laneAuth.lanes[1].status = 'failed'
    badEvidence.fresh.png.signatureMatches = false
    expect(verifyErrorAnalysisEvidence({ historical, fresh: bad, evidence: badEvidence }).join('\n'))
      .toMatch(/no required content object|hash baseline|lane authentication|PNG/i)
  })

  it('rejects a creator request for an object the reconciled manifest says was reused', () => {
    const badEvidence = structuredClone(evidence)
    badEvidence.fresh.creatorLabels = ['create-object-1-Reusable Dashboard']
    expect(verifyErrorAnalysisEvidence({ historical, fresh, evidence: badEvidence }).join('\n'))
      .toMatch(/reused object was dispatched/i)
  })

  it('rejects any persisted runtime credential finding without echoing its value', () => {
    const badEvidence = structuredClone(evidence)
    badEvidence.fresh.credentialExposure = [{ path: 'profiles_snapshot.json', keys: ['profiles.default.password'] }]
    expect(verifyErrorAnalysisEvidence({ historical, fresh, evidence: badEvidence }).join('\n'))
      .toMatch(/persisted runtime credentials.*profiles_snapshot\.json/i)
  })

  it('rejects unreadable JSON because credential safety cannot be verified', () => {
    const badEvidence = structuredClone(evidence)
    badEvidence.fresh.credentialExposure = [{ path: 'broken.json', keys: [], error: 'SyntaxError' }]
    expect(verifyErrorAnalysisEvidence({ historical, fresh, evidence: badEvidence }).join('\n'))
      .toMatch(/credential safety is unverifiable.*broken\.json/i)
  })
})

describe('error-analysis persisted credential scan', () => {
  it('scans JSONL and generic textual artifacts against inventory secret fingerprints', async () => {
    const runDir = mkdtempSync(join(tmpdir(), 'qbt-credential-scan-'))
    const secret = 'inventory-runtime-sentinel'
    writeFileSync(join(runDir, 'events.jsonl'), `${JSON.stringify({ detail: secret })}\n`)
    writeFileSync(join(runDir, 'creator.prompt'), `generic=${secret}\n`)
    try {
      const findings = await credentialExposure(runDir, [secret])
      expect(findings.map((row) => row.path).sort()).toEqual(['creator.prompt', 'events.jsonl'])
      expect(JSON.stringify(findings)).not.toContain(secret)
    } finally {
      rmSync(runDir, { recursive: true, force: true })
    }
  })
})
