import { describe, it, expect, afterEach, vi } from 'vitest'
import { spawnSync } from 'node:child_process'
import { readFileSync, writeFileSync, mkdirSync, mkdtempSync, rmSync, readdirSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve, dirname } from 'node:path'
import { fileURLToPath } from 'node:url'
import { upsertParityMap } from '../lib/featureTypeRouting.mjs'
import { isFeatureTypeResolutionPersistable, persistFeatureTypeResolution } from '../lib/runPhase.mjs'

const TEST_DIR = dirname(fileURLToPath(import.meta.url))
const SKILL_ROOT = resolve(TEST_DIR, '..', '..')
const XMINDMARK_FIXTURE_PLAN = readFileSync(join(TEST_DIR, 'fixtures', 'xmindmark', 'qa_plan_final.md'), 'utf8')
const REAL_PARITY_MAP_PATH = join(SKILL_ROOT, 'references', 'parity-map.json')

describe('upsertParityMap', () => {
  it('records a resolution immutably under features[key]', () => {
    const m0 = { features: {} }
    const m1 = upsertParityMap(m0, 'BCIN-8337', { feature_type: 'parity-port', legacy_reference: 'Developer/old Web' })
    expect(m1.features['BCIN-8337']).toEqual({ feature_type: 'parity-port', legacy_reference: 'Developer/old Web' })
    expect(m0.features['BCIN-8337']).toBeUndefined() // no mutation
  })
})

describe('upsertParityMap — additive-field merge (ADR 0019, item 001 criterion 7)', () => {
  it('preserves hand-authored capability_matrix/sources when re-persisting only routing fields', () => {
    const seeded = {
      features: {
        'BCIN-8337': {
          feature_type: 'parity-port',
          legacy_reference: 'Developer / old Web',
          capability_matrix: 'capability-matrix-advanced-sort',
          sources: ['kb:KB236004'],
        },
      },
    }
    const rePersisted = upsertParityMap(seeded, 'BCIN-8337', {
      feature_type: 'parity-port',
      legacy_reference: 'Developer / old Web',
    })
    expect(rePersisted.features['BCIN-8337']).toEqual({
      feature_type: 'parity-port',
      legacy_reference: 'Developer / old Web',
      capability_matrix: 'capability-matrix-advanced-sort',
      sources: ['kb:KB236004'],
    })
  })

  it('overwrites routing fields (T0 correction) while retaining omitted additive fields', () => {
    const seeded = {
      features: { 'BCIN-8337': { feature_type: 'enhancement', legacy_reference: null, capability_matrix: 'capability-matrix-advanced-sort' } },
    }
    const corrected = upsertParityMap(seeded, 'BCIN-8337', { feature_type: 'parity-port', legacy_reference: 'Workstation' })
    expect(corrected.features['BCIN-8337'].feature_type).toBe('parity-port')
    expect(corrected.features['BCIN-8337'].legacy_reference).toBe('Workstation')
    expect(corrected.features['BCIN-8337'].capability_matrix).toBe('capability-matrix-advanced-sort')
  })

  it('does not mutate the input map', () => {
    const m0 = { features: { 'BCIN-8337': { feature_type: 'parity-port', capability_matrix: 'x' } } }
    upsertParityMap(m0, 'BCIN-8337', { feature_type: 'parity-port' })
    expect(m0.features['BCIN-8337']).toEqual({ feature_type: 'parity-port', capability_matrix: 'x' })
  })
})

// Task 4.6 Step 5 — runPhase7 gate: only a T0-decided or a T3-answered
// (type_unconfirmed:false) resolution accretes into parity-map.json. A bare
// T3 nag (type_unconfirmed:true) or a pre-Milestone-④ run with no routing at
// all (feature_type unset) must NOT persist — that would silently promote an
// unverified guess into a future T1 auto-decide (ADR 0014).
describe('isFeatureTypeResolutionPersistable', () => {
  it('is true for a T0/T1/T2-decided resolution', () => {
    expect(isFeatureTypeResolutionPersistable({ feature_type: 'parity-port', type_unconfirmed: false })).toBe(true)
  })

  it('is false for an unconfirmed T3 guess', () => {
    expect(isFeatureTypeResolutionPersistable({ feature_type: 'net-new', type_unconfirmed: true })).toBe(false)
  })

  it('is false when feature_type was never resolved (pre-Milestone-④ runs)', () => {
    expect(isFeatureTypeResolutionPersistable({ feature_type: null, type_unconfirmed: false })).toBe(false)
    expect(isFeatureTypeResolutionPersistable({})).toBe(false)
  })
})

describe('persistFeatureTypeResolution (I/O against a temp parity-map.json)', () => {
  let dir

  afterEach(() => {
    if (dir) {
      rmSync(dir, { recursive: true, force: true })
      dir = undefined
    }
  })

  it('creates parity-map.json when absent and writes the resolution', async () => {
    dir = mkdtempSync(join(tmpdir(), 'parity-map-persist-'))
    const mapPath = join(dir, 'parity-map.json')

    await persistFeatureTypeResolution(mapPath, 'BCIN-8337', {
      feature_type: 'parity-port',
      legacy_reference: 'Developer/old Web',
    })

    const written = JSON.parse(readFileSync(mapPath, 'utf8'))
    expect(written.features['BCIN-8337']).toEqual({ feature_type: 'parity-port', legacy_reference: 'Developer/old Web' })
  })

  it('accretes — preserves existing entries for other features (never a wholesale rewrite)', async () => {
    dir = mkdtempSync(join(tmpdir(), 'parity-map-persist-'))
    const mapPath = join(dir, 'parity-map.json')
    writeFileSync(mapPath, JSON.stringify({ features: { 'BCIN-0001': { feature_type: 'net-new', legacy_reference: null } } }))

    await persistFeatureTypeResolution(mapPath, 'BCIN-8337', {
      feature_type: 'parity-port',
      legacy_reference: 'Developer/old Web',
    })

    const written = JSON.parse(readFileSync(mapPath, 'utf8'))
    expect(written.features['BCIN-0001']).toEqual({ feature_type: 'net-new', legacy_reference: null })
    expect(written.features['BCIN-8337']).toEqual({ feature_type: 'parity-port', legacy_reference: 'Developer/old Web' })
  })

  it('is idempotent — re-running the same resolution twice yields the same entry', async () => {
    dir = mkdtempSync(join(tmpdir(), 'parity-map-persist-'))
    const mapPath = join(dir, 'parity-map.json')

    const resolution = { feature_type: 'enhancement', legacy_reference: null }
    await persistFeatureTypeResolution(mapPath, 'BCIN-9999', resolution)
    await persistFeatureTypeResolution(mapPath, 'BCIN-9999', resolution)

    const written = JSON.parse(readFileSync(mapPath, 'utf8'))
    expect(written.features['BCIN-9999']).toEqual(resolution)
    expect(Object.keys(written.features)).toEqual(['BCIN-9999'])
  })

  it('degrades on malformed JSON instead of throwing (guard, not crash)', async () => {
    dir = mkdtempSync(join(tmpdir(), 'parity-map-persist-'))
    const mapPath = join(dir, 'parity-map.json')
    writeFileSync(mapPath, '{ not valid json')

    await persistFeatureTypeResolution(mapPath, 'BCIN-8337', {
      feature_type: 'parity-port',
      legacy_reference: 'Developer/old Web',
    })

    const written = JSON.parse(readFileSync(mapPath, 'utf8'))
    expect(written.features['BCIN-8337']).toEqual({ feature_type: 'parity-port', legacy_reference: 'Developer/old Web' })
  })

  // Fix round 1, Finding 10 (mitigation, not a full fix — true cross-process
  // locking is a named follow-up, see 001-notes.md "## Follow-ups"): re-read
  // the file immediately before writing (folds the ENOENT check into the same
  // read attempt rather than a separate fileExists() pre-check, shrinking the
  // read-write gap), and write via temp-file + atomic rename so a crash
  // mid-write never corrupts the file.
  describe('mitigation: fresh re-read + atomic write', () => {
    it('a simply-absent map file logs NO warning (ENOENT is the expected common case, stays silent)', async () => {
      dir = mkdtempSync(join(tmpdir(), 'parity-map-persist-'))
      const mapPath = join(dir, 'parity-map.json')
      const warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => {})

      await persistFeatureTypeResolution(mapPath, 'BCIN-8337', { feature_type: 'parity-port', legacy_reference: 'X' })

      expect(warnSpy).not.toHaveBeenCalled()
      warnSpy.mockRestore()
    })

    it('a malformed existing map file still logs the "not valid JSON" warning (loud degrade preserved)', async () => {
      dir = mkdtempSync(join(tmpdir(), 'parity-map-persist-'))
      const mapPath = join(dir, 'parity-map.json')
      writeFileSync(mapPath, '{ not valid json')
      const warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => {})

      await persistFeatureTypeResolution(mapPath, 'BCIN-8337', { feature_type: 'parity-port', legacy_reference: 'X' })

      expect(warnSpy).toHaveBeenCalled()
      expect(warnSpy.mock.calls.some(([msg]) => /not valid JSON/i.test(String(msg)))).toBe(true)
      warnSpy.mockRestore()
    })

    it('leaves no *.tmp residue in the directory after a successful write (atomic temp-file + rename)', async () => {
      dir = mkdtempSync(join(tmpdir(), 'parity-map-persist-'))
      const mapPath = join(dir, 'parity-map.json')

      await persistFeatureTypeResolution(mapPath, 'BCIN-8337', { feature_type: 'parity-port', legacy_reference: 'X' })

      const files = readdirSync(dir)
      expect(files).toEqual(['parity-map.json'])
      expect(files.some((f) => f.includes('.tmp'))).toBe(false)
    })
  })
})

// Task 4.6 Step 5 — runPhase7 wiring, end to end via the real CLI entrypoint.
// getSkillRoot() has no test-injectable override for an ordinary (non-snapshot)
// checkout, so persistFeatureTypeResolution's real call site inside runPhase7
// always targets the COMMITTED references/parity-map.json — a subprocess run
// that hit the persist branch would write test data into that committed file.
// This fixture therefore leaves feature_type unset (the realistic
// pre-Milestone-④ / no-phase2_5 case) so isFeatureTypeResolutionPersistable
// gates the write off, and asserts the real file is byte-identical
// before/after as a belt-and-suspenders safety check. The write path itself
// (create / accrete / idempotent / malformed-guard) is proven in isolation
// against temp files by the persistFeatureTypeResolution describe block above.
describe('runPhase7 wiring (subprocess, real CLI entrypoint)', () => {
  let runDir
  let parityMapBefore

  afterEach(() => {
    if (runDir) {
      rmSync(runDir, { recursive: true, force: true })
      runDir = undefined
    }
  })

  it('writes refine_evidence_manifest.json and does not touch parity-map.json when feature_type is unresolved', () => {
    parityMapBefore = readFileSync(REAL_PARITY_MAP_PATH, 'utf8')

    const featureId = 'TEST-PHASE7-MANIFEST-1'
    runDir = mkdtempSync(join(tmpdir(), 'phase7-manifest-'))
    mkdirSync(join(runDir, 'context'), { recursive: true })
    mkdirSync(join(runDir, 'drafts'), { recursive: true })

    writeFileSync(join(runDir, 'drafts', 'qa_plan_phase6_r1.md'), XMINDMARK_FIXTURE_PLAN)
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
      // No phase 2.5 in this run — feature_type/type_unconfirmed are unset,
      // exactly the pre-Milestone-④ shape isFeatureTypeResolutionPersistable
      // must gate off.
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
        // EVAL_FIXTURES_DIR (any truthy value) makes runPhaseCli's phase7
        // branch skip the wiki-knowledge-injection step, which otherwise
        // writes into the committed strategy-knowledge data directory.
        env: { ...process.env, EVAL_FIXTURES_DIR: '1' },
      }
    )

    expect(result.status, `stdout:\n${result.stdout}\nstderr:\n${result.stderr}`).toBe(0)
    expect(result.stdout).toContain('PHASE_7_COMPLETE')
    expect(result.stdout).not.toContain('PHASE_7_PARITY_MAP_PERSISTED')

    const manifest = JSON.parse(readFileSync(join(runDir, 'refine_evidence_manifest.json'), 'utf8'))
    expect(manifest.hashes['coverage_spine.json']).toMatch(/^[0-9a-f]{64}$/)
    expect(manifest.hashes[join('context', `jira_issue_${featureId}.md`)]).toMatch(/^[0-9a-f]{64}$/)

    const parityMapAfter = readFileSync(REAL_PARITY_MAP_PATH, 'utf8')
    expect(parityMapAfter).toBe(parityMapBefore)
  })
})
