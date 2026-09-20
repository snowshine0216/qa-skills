// Item 1 (plan 2026-07-16 v5, ADR 0025 §6): the parity map moved from a single
// references/parity-map.json document to per-feature SHARDS at
// references/parity-map/<KEY>.json, injectable via FQPO_PARITY_MAP_DIR. This
// file exercises capability/featureTypeResolutionPersist.mjs's phase-7 wrapper —
// isFeatureTypeResolutionPersistable (the gate) and persistFeatureTypeResolution
// (the compatibility-backstop writer, which now just delegates to parityMapStore's
// persistFeatureDecision — runPhase.mjs's former re-export facade over both was
// removed in batch 9). It does
// NOT re-test what's already covered elsewhere:
//   - upsertParityMap is GONE — mergeParityEntry (its pure replacement) is
//     tested exhaustively in featureTypeRouting.test.mjs.
//   - the store's own read/write/merge/fail-closed matrix (readParityShard,
//     updateParityShard, persistFeatureDecision) is tested exhaustively in
//     parityMapStore.test.mjs.
import { describe, it, expect, afterEach } from 'vitest'
import { spawnSync } from 'node:child_process'
import { readFileSync, writeFileSync, mkdirSync, mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve, dirname } from 'node:path'
import { fileURLToPath } from 'node:url'
import { shardPathFor } from '../../lib/capability/parityMapStore.mjs'
import { isFeatureTypeResolutionPersistable, persistFeatureTypeResolution } from '../../lib/capability/featureTypeResolutionPersist.mjs'

const TEST_DIR = dirname(fileURLToPath(import.meta.url))
const SKILL_ROOT = resolve(TEST_DIR, '..', '..', '..')
const PUBLICATION_FIXTURE_PLAN = readFileSync(join(TEST_DIR, '..', 'fixtures', 'publication', 'qa_plan_final.md'), 'utf8')

// Task 4.6 Step 5 — runPhase7 gate: only a T0-decided or a T3-answered
// (type_unconfirmed:false) resolution accretes into the parity map. ADR 0025
// deleted T2/T3 inference and type_unconfirmed along with it — a run either
// decided BOTH fields or halted, so the gate is now a straight AND of
// feature_type and capability_applicability (no separate confirmation flag
// left to check).
describe('isFeatureTypeResolutionPersistable', () => {
  it('is true for a fully-decided resolution (feature_type + capability_applicability)', () => {
    expect(isFeatureTypeResolutionPersistable({ feature_type: 'parity-port', capability_applicability: 'required' })).toBe(true)
  })

  it('is false when capability_applicability is missing — feature_type alone is not a complete two-field decision', () => {
    expect(isFeatureTypeResolutionPersistable({ feature_type: 'parity-port' })).toBe(false)
  })

  it('is false when feature_type was never resolved (pre-Milestone-④ runs)', () => {
    expect(isFeatureTypeResolutionPersistable({ feature_type: null, capability_applicability: 'required' })).toBe(false)
    expect(isFeatureTypeResolutionPersistable({})).toBe(false)
  })
})

describe('persistFeatureTypeResolution (I/O against a temp shard dir)', () => {
  let dir

  afterEach(() => {
    if (dir) {
      rmSync(dir, { recursive: true, force: true })
      dir = undefined
    }
  })

  it('creates the shard when absent and writes the resolution', async () => {
    dir = mkdtempSync(join(tmpdir(), 'parity-shard-persist-'))

    await persistFeatureTypeResolution(dir, 'BCIN-8337', {
      feature_type: 'parity-port',
      legacy_reference: 'Developer/old Web',
      capability_applicability: 'required',
    })

    const written = JSON.parse(readFileSync(shardPathFor(dir, 'BCIN-8337'), 'utf8'))
    expect(written).toEqual({
      schema_version: 1,
      feature_key: 'BCIN-8337',
      entry: { feature_type: 'parity-port', legacy_reference: 'Developer/old Web', capability_applicability: 'required' },
    })
  })

  it('accretes — one file per feature, so a sibling shard is untouched (never a wholesale rewrite)', async () => {
    dir = mkdtempSync(join(tmpdir(), 'parity-shard-persist-'))
    writeFileSync(shardPathFor(dir, 'BCIN-0001'), JSON.stringify({
      schema_version: 1, feature_key: 'BCIN-0001', entry: { feature_type: 'net-new', capability_applicability: 'not-applicable' },
    }))

    await persistFeatureTypeResolution(dir, 'BCIN-8337', {
      feature_type: 'parity-port',
      legacy_reference: 'Developer/old Web',
      capability_applicability: 'required',
    })

    expect(JSON.parse(readFileSync(shardPathFor(dir, 'BCIN-0001'), 'utf8')).entry)
      .toEqual({ feature_type: 'net-new', capability_applicability: 'not-applicable' })
    expect(JSON.parse(readFileSync(shardPathFor(dir, 'BCIN-8337'), 'utf8')).entry)
      .toEqual({ feature_type: 'parity-port', legacy_reference: 'Developer/old Web', capability_applicability: 'required' })
  })

  it('is idempotent — re-running the same resolution twice yields the same entry', async () => {
    dir = mkdtempSync(join(tmpdir(), 'parity-shard-persist-'))
    const resolution = { feature_type: 'enhancement', legacy_reference: null, capability_applicability: 'required' }

    await persistFeatureTypeResolution(dir, 'BCIN-9999', resolution)
    await persistFeatureTypeResolution(dir, 'BCIN-9999', resolution)

    expect(JSON.parse(readFileSync(shardPathFor(dir, 'BCIN-9999'), 'utf8')).entry).toEqual(resolution)
  })

  // ADR 0019: a decision re-persist (e.g. an operator T0 correction landing on
  // a feature that already has a researched capability association) must
  // never erase capability_matrix/sources — mergeParityEntry is additive
  // (spread over existing), not a replace.
  it('additive merge — re-persisting only decision fields never drops capability_matrix/sources', async () => {
    dir = mkdtempSync(join(tmpdir(), 'parity-shard-persist-'))
    writeFileSync(shardPathFor(dir, 'BCIN-8337'), JSON.stringify({
      schema_version: 1,
      feature_key: 'BCIN-8337',
      entry: {
        feature_type: 'parity-port',
        legacy_reference: 'Developer / old Web',
        capability_applicability: 'required',
        capability_matrix: 'capability-matrix-advanced-sort',
        sources: ['kb:KB236004'],
      },
    }))

    // persistFeatureTypeResolution (unlike the store's persistFeatureDecision
    // it delegates to) does not return the committed entry, so the merge is
    // observed by reading the shard back off disk.
    await persistFeatureTypeResolution(dir, 'BCIN-8337', {
      feature_type: 'parity-port',
      legacy_reference: 'Developer / old Web',
      capability_applicability: 'required',
    })

    const entry = JSON.parse(readFileSync(shardPathFor(dir, 'BCIN-8337'), 'utf8')).entry
    expect(entry).toMatchObject({ capability_matrix: 'capability-matrix-advanced-sort', sources: ['kb:KB236004'] })
  })

  // ADR 0025 replaced fail-open with fail-closed DELIBERATELY (plan Item 1).
  // The old inline persistFeatureTypeResolution "degraded" a malformed
  // parity-map.json by silently rewriting it to a fresh `{ features: {} }`
  // base — which would erase every OTHER feature's persisted answer the
  // moment any single bit rotted, and could silently re-ask (or worse,
  // silently re-decide) a feature whose real answer was still sitting there,
  // just unparseable. A corrupt persisted answer must never look like an
  // absent one, so the store throws instead and this wrapper does not catch it.
  it('a corrupt shard makes persistence THROW, leaving bytes byte-identical (fail-closed, not fail-open)', async () => {
    dir = mkdtempSync(join(tmpdir(), 'parity-shard-persist-'))
    const path = shardPathFor(dir, 'BCIN-8337')
    writeFileSync(path, '{ not valid json')

    await expect(persistFeatureTypeResolution(dir, 'BCIN-8337', {
      feature_type: 'parity-port', legacy_reference: 'Developer/old Web', capability_applicability: 'required',
    })).rejects.toThrow(/PARITY_MAP_/)

    expect(readFileSync(path, 'utf8')).toBe('{ not valid json')
  })
})

// Task 4.6 Step 5 — runPhase7 wiring, end to end via the real CLI entrypoint.
// FQPO_PARITY_MAP_DIR (ADR 0025 §6) makes the shard directory injectable, so
// unlike the old parity-map.json (which had no test-injectable override and
// forced this fixture to leave feature_type unset just to dodge writing into
// the committed file), this run points FQPO_PARITY_MAP_DIR at a throwaway temp
// dir and drives a resolution through the real write path, asserting the
// resulting shard file directly. The write path's own internals (create /
// accrete / idempotent / additive-merge / fail-closed) stay proven in
// isolation by the persistFeatureTypeResolution describe block above; this
// test proves runPhase7 actually wires them up end to end.
describe('runPhase7 wiring (subprocess, real CLI entrypoint)', () => {
  let runDir
  let shardDir

  afterEach(() => {
    if (runDir) {
      rmSync(runDir, { recursive: true, force: true })
      runDir = undefined
    }
    if (shardDir) {
      rmSync(shardDir, { recursive: true, force: true })
      shardDir = undefined
    }
  })

  it('writes refine_evidence_manifest.json and persists the decided resolution into <FQPO_PARITY_MAP_DIR>/<KEY>.json', () => {
    const featureId = 'TEST-PHASE7-MANIFEST-1'
    runDir = mkdtempSync(join(tmpdir(), 'phase7-manifest-'))
    shardDir = mkdtempSync(join(tmpdir(), 'phase7-shard-'))
    mkdirSync(join(runDir, 'context'), { recursive: true })
    mkdirSync(join(runDir, 'drafts'), { recursive: true })

    writeFileSync(join(runDir, 'drafts', 'qa_plan_phase6_r1.md'), PUBLICATION_FIXTURE_PLAN)
    writeFileSync(join(runDir, 'context', `request_fulfillment_${featureId}.json`), JSON.stringify({ requirements: [] }))
    writeFileSync(join(runDir, 'context', `jira_issue_${featureId}.md`), '# Jira Issue\n\nSummary: test fixture\n')
    writeFileSync(join(runDir, 'coverage_spine.json'), JSON.stringify({ dimensions: [] }))

    const task = {
      feature_id: featureId,
      primary_feature_id: featureId,
      run_key: 'test-run-phase7-1',
      overall_status: 'in_progress',
      current_phase: 'phase_6_quality_refactor',
      report_state: 'CONTEXT_ONLY',
      selected_mode: 'auto',
      requested_source_families: ['jira'],
      completed_source_families: ['jira'],
      deep_research_topics: [],
      supporting_issue_keys: [],
      has_supporting_artifacts: false,
      spawn_plan: [],
      artifacts: {},
      latest_draft_version: null,
      latest_draft_path: null,
      latest_draft_phase: null,
      latest_review_version: null,
      latest_validation_version: null,
      // A decided-but-not-applicable answer: complete enough to persist
      // (exercises isFeatureTypeResolutionPersistable's true branch) while
      // staying off the `required` completeness gate (no legacy_reference /
      // capability-article machinery needed for this fixture).
      feature_type: 'net-new',
      legacy_reference: null,
      capability_applicability: 'not-applicable',
      created_at: new Date().toISOString(),
      updated_at: new Date().toISOString(),
    }
    writeFileSync(join(runDir, 'task.json'), JSON.stringify(task, null, 2))
    writeFileSync(join(runDir, 'run.json'), JSON.stringify({
      run_key: 'test-run-phase7-1',
      wiki_knowledge_slugs: [],
      blocking_issues: [],
      advisories: [],
      bypass_audit_log: [],
      spawn_history: [],
      updated_at: new Date().toISOString(),
    }, null, 2))

    const result = spawnSync(
      process.execPath,
      ['scripts/lib/runPhase.mjs', 'phase7', featureId, runDir, '--dry-run'],
      {
        cwd: SKILL_ROOT,
        timeout: 30_000,
        encoding: 'utf8',
        env: {
          ...process.env,
          // Points the write at a throwaway dir — the committed shards are
          // never a test's write target (test-setup/parity-map-isolation.mjs
          // does this globally too; set explicitly here so this test's
          // shard-file assertion has a directory it fully controls).
          FQPO_PARITY_MAP_DIR: shardDir,
          // EVAL_FIXTURES_DIR (any truthy value) makes runPhaseCli's phase7
          // branch skip the wiki-knowledge-injection step, which otherwise
          // writes into the committed strategy-knowledge data directory.
          EVAL_FIXTURES_DIR: '1',
        },
      }
    )

    expect(result.status, `stdout:\n${result.stdout}\nstderr:\n${result.stderr}`).toBe(0)
    expect(result.stdout).toContain('PHASE_7_COMPLETE')
    expect(result.stdout).toContain('PHASE_7_PARITY_MAP_PERSISTED')

    const manifest = JSON.parse(readFileSync(join(runDir, 'refine_evidence_manifest.json'), 'utf8'))
    expect(manifest.hashes['coverage_spine.json']).toMatch(/^[0-9a-f]{64}$/)
    expect(manifest.hashes[join('context', `jira_issue_${featureId}.md`)]).toMatch(/^[0-9a-f]{64}$/)

    const shard = JSON.parse(readFileSync(shardPathFor(shardDir, featureId), 'utf8'))
    expect(shard.schema_version).toBe(1)
    expect(shard.feature_key).toBe(featureId)
    expect(shard.entry).toMatchObject({ feature_type: 'net-new', capability_applicability: 'not-applicable' })
  })
})
