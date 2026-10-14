// Mirrored leaf test for scripts/lib/phase0/runPhase0.mjs. refreshAndPromoteKnowledge
// already has dedicated coverage in scripts/test/knowledge/refreshAndPromoteKnowledge.test.mjs
// (imported from this same leaf path already); runPhase0's happy path and the
// EVAL_FIXTURES_DIR bypass go through subprocess-level coverage in
// scripts/test/runPhaseCli.smoke.test.mjs / cliMatrix.runPhase.test.mjs. This
// file adds the two pieces of this leaf with no coverage anywhere:
// reindexKnowledgeCatalog (the in-process catalog rebuild) and runPhase0's
// CONCURRENT_RUN_BLOCKED guard (prepareTaskForPhase0).
import { describe, it, expect, afterEach, beforeEach, vi } from 'vitest'
import { createHash } from 'node:crypto'
import { existsSync, mkdtempSync, mkdirSync, readFileSync, writeFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { runPhase0 } from '../../lib/phase0/runPhase0.mjs'
import { reindexKnowledgeCatalog } from '../../lib/phase0/knowledgeRefresh.mjs'
import { retrieveWikiKnowledge } from '../../lib/phase0/wikiKnowledgeRetrieval.mjs'
import { frozenRuntimeDigest } from '../../lib/frozenEvidence/runtime.mjs'

describe('reindexKnowledgeCatalog', () => {
  let knowledgeDir
  afterEach(() => {
    if (knowledgeDir) { rmSync(knowledgeDir, { recursive: true, force: true }); knowledgeDir = undefined }
  })

  it('returns 0 and writes _catalog.json + _index.md for an empty knowledge directory', async () => {
    knowledgeDir = mkdtempSync(join(tmpdir(), 'reindex-catalog-'))
    const count = await reindexKnowledgeCatalog(knowledgeDir)
    expect(count).toBe(0)
    expect(existsSync(join(knowledgeDir, '_catalog.json'))).toBe(true)
    expect(existsSync(join(knowledgeDir, '_index.md'))).toBe(true)
    const catalog = JSON.parse(readFileSync(join(knowledgeDir, '_catalog.json'), 'utf8'))
    expect(catalog.entries).toEqual([])
  })
})

describe('runPhase0 — CONCURRENT_RUN_BLOCKED guard', () => {
  let runDir
  let previousRunKeyEnv
  let previousEvalFixturesEnv
  let previousKnowledgeDirEnv
  let designMapDir
  let previousDesignMapEnv
  let previousDesignIngestionEnv
  afterEach(() => {
    vi.unstubAllEnvs()
    if (runDir) { rmSync(runDir, { recursive: true, force: true }); runDir = undefined }
    if (designMapDir) { rmSync(designMapDir, { recursive: true, force: true }); designMapDir = undefined }
    if (previousRunKeyEnv === undefined) delete process.env.FQPO_RUN_KEY
    else process.env.FQPO_RUN_KEY = previousRunKeyEnv
    if (previousEvalFixturesEnv === undefined) delete process.env.EVAL_FIXTURES_DIR
    else process.env.EVAL_FIXTURES_DIR = previousEvalFixturesEnv
    if (previousKnowledgeDirEnv === undefined) delete process.env.KNOWLEDGE_DIR
    else process.env.KNOWLEDGE_DIR = previousKnowledgeDirEnv
    if (previousDesignMapEnv === undefined) delete process.env.FQPO_DESIGN_MAP_DIR
    else process.env.FQPO_DESIGN_MAP_DIR = previousDesignMapEnv
    if (previousDesignIngestionEnv === undefined) delete process.env.FQPO_DESIGN_INGESTION
    else process.env.FQPO_DESIGN_INGESTION = previousDesignIngestionEnv
  })

  // The design-link gate runs before anything expensive, so every full-phase0 case
  // below has to answer it. Isolated shard dir — never the committed design-map.
  function declareNoDesign() {
    designMapDir = mkdtempSync(join(tmpdir(), 'phase0-design-map-'))
    previousDesignMapEnv = process.env.FQPO_DESIGN_MAP_DIR
    previousDesignIngestionEnv = process.env.FQPO_DESIGN_INGESTION
    process.env.FQPO_DESIGN_MAP_DIR = designMapDir
    process.env.FQPO_DESIGN_INGESTION = 'skipped'
    // The ask-once feature decision (#959) is answered too, into an isolated shard dir.
    vi.stubEnv('FQPO_PARITY_MAP_DIR', join(designMapDir, 'parity-map'))
    vi.stubEnv('FQPO_FEATURE_TYPE', 'net-new')
  }

  it('rejects a run whose FQPO_RUN_KEY differs from an already-active task.run_key, before any wiki/network work runs', async () => {
    const featureId = 'TEST-CONCURRENT-RUN'
    runDir = mkdtempSync(join(tmpdir(), 'phase0-concurrent-'))
    mkdirSync(join(runDir, 'context'), { recursive: true })
    writeFileSync(join(runDir, 'task.json'), JSON.stringify({
      feature_id: featureId, run_key: 'existing-run-key', overall_status: 'in_progress',
    }, null, 2))
    writeFileSync(join(runDir, 'run.json'), '{}')

    previousEvalFixturesEnv = process.env.EVAL_FIXTURES_DIR
    delete process.env.EVAL_FIXTURES_DIR
    previousRunKeyEnv = process.env.FQPO_RUN_KEY
    process.env.FQPO_RUN_KEY = 'a-different-incoming-run-key'
    // Sandbox refreshAndPromoteKnowledge away from the real repo knowledge/ dir —
    // this test only cares about the guard, which fires before that step anyway.
    previousKnowledgeDirEnv = process.env.KNOWLEDGE_DIR
    process.env.KNOWLEDGE_DIR = join(runDir, 'nonexistent-knowledge-dir')

    await expect(runPhase0(featureId, runDir)).rejects.toThrow(
      /CONCURRENT_RUN_BLOCKED: active run existing-run-key detected/
    )
  })

  it('does not block when FQPO_RUN_KEY matches the already-active task.run_key', async () => {
    const featureId = 'TEST-CONCURRENT-RUN-MATCH'
    runDir = mkdtempSync(join(tmpdir(), 'phase0-concurrent-'))
    mkdirSync(join(runDir, 'context'), { recursive: true })
    writeFileSync(join(runDir, 'task.json'), JSON.stringify({
      feature_id: featureId, run_key: 'same-run-key', overall_status: 'in_progress',
    }, null, 2))
    writeFileSync(join(runDir, 'run.json'), '{}')

    previousEvalFixturesEnv = process.env.EVAL_FIXTURES_DIR
    delete process.env.EVAL_FIXTURES_DIR
    previousRunKeyEnv = process.env.FQPO_RUN_KEY
    process.env.FQPO_RUN_KEY = 'same-run-key'
    previousKnowledgeDirEnv = process.env.KNOWLEDGE_DIR
    process.env.KNOWLEDGE_DIR = join(runDir, 'nonexistent-knowledge-dir')
    declareNoDesign()

    // A matching run key clears the guard and the rest of phase0 (wiki
    // retrieval, runtime setup) completes for real against this temp runDir.
    await expect(runPhase0(featureId, runDir)).resolves.toBeUndefined()
    const taskAfter = JSON.parse(readFileSync(join(runDir, 'task.json'), 'utf8'))
    expect(taskAfter.current_phase).toBe('phase_0_runtime_setup')

    // Fix round 1, Finding 3 (pin-down — Task 2's phase0 wiring had zero committed
    // coverage): a real runPhase0 run (a) writes context/evidence_state_<KEY>.json with
    // a non-empty sources set, and (b) defaults task.requested_source_families to
    // include 'github' even though the fixture above never requested it.
    expect(taskAfter.requested_source_families).toContain('github')
    const evidenceState = JSON.parse(readFileSync(join(runDir, 'context', `evidence_state_${featureId}.json`), 'utf8'))
    expect(evidenceState.feature_id).toBe(featureId)
    expect(Object.keys(evidenceState.sources).length).toBeGreaterThan(0)
    expect(evidenceState.sources).toHaveProperty('github')
    // The design answer this test declared is recorded on the task, so the final
    // plan header can disclose the skip rather than silently omitting the row.
    expect(taskAfter.design_ingestion_skipped).toBe(true)
  })
})

describe('runPhase0 — design-link gate', () => {
  let runDir
  let designMapDir
  let savedEnv

  beforeEach(() => {
    savedEnv = { ...process.env }
    runDir = mkdtempSync(join(tmpdir(), 'phase0-design-'))
    designMapDir = mkdtempSync(join(tmpdir(), 'phase0-design-map-'))
    mkdirSync(join(runDir, 'context'), { recursive: true })
    writeFileSync(join(runDir, 'task.json'), JSON.stringify({ feature_id: 'TEST-DESIGN-GATE' }, null, 2))
    writeFileSync(join(runDir, 'run.json'), '{}')
    process.env.FQPO_DESIGN_MAP_DIR = designMapDir
    delete process.env.EVAL_FIXTURES_DIR
    delete process.env.FQPO_SEED_CONFLUENCE_URL
    delete process.env.FQPO_DESIGN_INGESTION
    process.env.KNOWLEDGE_DIR = join(runDir, 'nonexistent-knowledge-dir')
  })

  afterEach(() => {
    process.env = savedEnv
    vi.restoreAllMocks()
    rmSync(runDir, { recursive: true, force: true })
    rmSync(designMapDir, { recursive: true, force: true })
  })

  // The pilot's headline friction: a run with no design link proceeded anyway and
  // drove its whole wiki retrieval off the bare Jira key. It must halt instead,
  // BEFORE the knowledge refresh, so nothing is spent on an under-evidenced run.
  it('halts with exit 7 before any knowledge work when no design answer exists', async () => {
    const requestPath = join(runDir, 'operator-request.md')
    writeFileSync(requestPath, 'Generate a plan for BCIN-8194 with Admin REST coverage.\n', 'utf8')
    process.env.FQPO_REQUEST_FILE = requestPath
    const logs = []
    vi.spyOn(console, 'log').mockImplementation((m) => logs.push(String(m)))
    vi.spyOn(process, 'exit').mockImplementation((code) => { throw new Error(`EXIT_${code}`) })

    await expect(runPhase0('TEST-DESIGN-GATE', runDir)).rejects.toThrow('EXIT_7')

    expect(logs.join('\n')).toContain('HALT_DESIGN_LINK_UNCONFIRMED')
    // Nothing downstream ran: no evidence-state artifact was produced.
    expect(existsSync(join(runDir, 'context', 'evidence_state_TEST-DESIGN-GATE.json'))).toBe(false)
    // The request is captured before any phase-0 step that may stop or spawn.
    // Persist it at that boundary so a later --resume without --request-file
    // cannot silently lose the operator's routing and coverage requirements.
    const taskAfter = JSON.parse(readFileSync(join(runDir, 'task.json'), 'utf8'))
    expect(taskAfter.raw_user_request_text).toBe('Generate a plan for BCIN-8194 with Admin REST coverage.')
  })
})

describe('runPhase0 — frozen public provider boundary', () => {
  let runDir
  let savedEnv

  beforeEach(() => {
    savedEnv = { ...process.env }
    runDir = mkdtempSync(join(tmpdir(), 'phase0-frozen-public-'))
    mkdirSync(join(runDir, 'context'), { recursive: true })
    const runtime = {
      manifestPath: '/locked/manifest.json', manifestDigest: 'a'.repeat(64), featureId: 'FROZEN-PHASE0',
      lane: 'cutoff_clean', trial: 1, asOf: '2026-08-01T00:00:00.000Z',
      families: {
        jira: { status: 'frozen', files: [{ target_path: 'context/jira.md' }] },
        github: { status: 'frozen', files: [{ target_path: 'context/github.md' }] },
        wiki_knowledge: { status: 'frozen', files: [{ target_path: 'context/wiki_knowledge_FROZEN-PHASE0.md' }] },
      },
    }
    const binding = {
      manifest_path: runtime.manifestPath, manifest_digest: runtime.manifestDigest,
      runtime_digest: frozenRuntimeDigest(runtime), lane: runtime.lane, trial: runtime.trial,
    }
    writeFileSync(join(runDir, 'task.json'), JSON.stringify({
      feature_id: 'FROZEN-PHASE0', requested_source_families: ['jira', 'github'], frozen_evidence: binding,
    }))
    writeFileSync(join(runDir, 'run.json'), JSON.stringify({ frozen_evidence: binding }))
    writeFileSync(join(runDir, 'context', 'frozen_evidence_runtime.json'), JSON.stringify(runtime))
    process.env.FQPO_DESIGN_MAP_DIR = mkdtempSync(join(tmpdir(), 'phase0-frozen-design-'))
    process.env.FQPO_DESIGN_INGESTION = 'skipped'
  })

  afterEach(() => {
    process.env = savedEnv
    rmSync(runDir, { recursive: true, force: true })
  })

  it('runs catalog refresh while frozen Jira, Confluence, wiki retrieval, and runtime probes remain untouched', async () => {
    const refreshKnowledge = vi.fn(async () => {})
    const liveJira = vi.fn(() => { throw new Error('LIVE_JIRA_TOUCHED') })
    const liveConfluence = vi.fn(() => { throw new Error('LIVE_CONFLUENCE_TOUCHED') })
    const liveWikiRetrieval = vi.fn(() => { throw new Error('LIVE_WIKI_RETRIEVAL_TOUCHED') })
    const liveRuntimeProbe = vi.fn(() => { throw new Error('LIVE_RUNTIME_PROBE_TOUCHED') })
    await runPhase0('FROZEN-PHASE0', runDir, {
      refreshKnowledge,
      retrieveWiki: (args) => retrieveWikiKnowledge({
        ...args,
        liveDependencies: { enrichJira: liveJira, enrichConfluence: liveConfluence, loadRelevantKnowledge: liveWikiRetrieval },
      }),
      buildLiveRuntimeSetup: liveRuntimeProbe,
    })
    expect(refreshKnowledge).toHaveBeenCalledWith('FROZEN-PHASE0', runDir)
    expect(liveJira).not.toHaveBeenCalled()
    expect(liveConfluence).not.toHaveBeenCalled()
    expect(liveWikiRetrieval).not.toHaveBeenCalled()
    expect(liveRuntimeProbe).not.toHaveBeenCalled()
    expect(JSON.parse(readFileSync(join(runDir, 'task.json'), 'utf8')).wiki_knowledge_artifact_written).toBe(true)
  })

  it('fails binding integrity before any live Phase 0 provider when persisted frozen provenance has no runtime marker', async () => {
    rmSync(join(runDir, 'context', 'frozen_evidence_runtime.json'))
    const refreshKnowledge = vi.fn(() => { throw new Error('LIVE_REFRESH_TOUCHED') })
    const retrieveWiki = vi.fn(() => { throw new Error('LIVE_WIKI_TOUCHED') })
    const buildLiveRuntimeSetup = vi.fn(() => { throw new Error('LIVE_RUNTIME_TOUCHED') })

    await expect(runPhase0('FROZEN-PHASE0', runDir, {
      refreshKnowledge, retrieveWiki, buildLiveRuntimeSetup,
    })).rejects.toThrow(/FROZEN_EVIDENCE_(BINDING_INTEGRITY|GAP)/)

    expect(refreshKnowledge).not.toHaveBeenCalled()
    expect(retrieveWiki).not.toHaveBeenCalled()
    expect(buildLiveRuntimeSetup).not.toHaveBeenCalled()
  })
})

describe('runPhase0 — frozen/eval boundary', () => {
  let runDir
  let fixtureDir
  let savedEnv

  function writeEvalFixture() {
    fixtureDir = mkdtempSync(join(tmpdir(), 'phase0-eval-fixture-'))
    const marker = 'eval evidence must not be copied when frozen provenance exists\n'
    mkdirSync(join(fixtureDir, 'context'), { recursive: true })
    writeFileSync(join(fixtureDir, 'context', 'eval-marker.md'), marker)
    writeFileSync(join(fixtureDir, 'evidence_manifest.json'), JSON.stringify({
      files: [{ path: 'context/eval-marker.md', sha256: createHash('sha256').update(marker).digest('hex') }],
      generator_code_hash: 'test', source_files_hashed: [],
    }))
  }

  function writeMatchingFrozenProvenance({ runtime = null } = {}) {
    const frozenRuntime = runtime || {
      manifestPath: '/locked/manifest.json', manifestDigest: 'b'.repeat(64), featureId: 'FROZEN-EVAL',
      lane: 'cutoff_clean', trial: 3, asOf: '2026-08-01T00:00:00.000Z', families: {},
    }
    const binding = {
      manifest_path: frozenRuntime.manifestPath, manifest_digest: frozenRuntime.manifestDigest,
      runtime_digest: frozenRuntimeDigest(frozenRuntime), lane: frozenRuntime.lane, trial: frozenRuntime.trial,
    }
    writeFileSync(join(runDir, 'task.json'), JSON.stringify({ feature_id: 'FROZEN-EVAL', frozen_evidence: binding }))
    writeFileSync(join(runDir, 'run.json'), JSON.stringify({ frozen_evidence: binding }))
    if (runtime) writeFileSync(join(runDir, 'context', 'frozen_evidence_runtime.json'), JSON.stringify(runtime))
  }

  beforeEach(() => {
    savedEnv = { ...process.env }
    runDir = mkdtempSync(join(tmpdir(), 'phase0-frozen-eval-'))
    mkdirSync(join(runDir, 'context'), { recursive: true })
    writeEvalFixture()
    process.env.EVAL_FIXTURES_DIR = fixtureDir
  })

  afterEach(() => {
    vi.restoreAllMocks()
    process.env = savedEnv
    rmSync(runDir, { recursive: true, force: true })
    rmSync(fixtureDir, { recursive: true, force: true })
  })

  it('fails binding integrity before eval copying when persisted frozen provenance has no runtime marker', async () => {
    writeMatchingFrozenProvenance()
    const log = vi.spyOn(console, 'log').mockImplementation(() => {})

    await expect(runPhase0('FROZEN-EVAL', runDir)).rejects.toThrow(/FROZEN_EVIDENCE_BINDING_INTEGRITY.*runtime marker is missing/i)

    expect(existsSync(join(runDir, 'context', 'eval-marker.md'))).toBe(false)
    expect(log).not.toHaveBeenCalledWith('PHASE_0_COMPLETE')
  })

  it('rejects matching frozen runtime and eval fixture coexistence before eval copying', async () => {
    const runtime = {
      manifestPath: '/locked/manifest.json', manifestDigest: 'b'.repeat(64), featureId: 'FROZEN-EVAL',
      lane: 'cutoff_clean', trial: 3, asOf: '2026-08-01T00:00:00.000Z', families: {},
    }
    writeMatchingFrozenProvenance({ runtime })
    const log = vi.spyOn(console, 'log').mockImplementation(() => {})

    await expect(runPhase0('FROZEN-EVAL', runDir)).rejects.toThrow(/FROZEN_EVIDENCE_BINDING_INTEGRITY.*EVAL_FIXTURES_DIR/i)

    expect(existsSync(join(runDir, 'context', 'eval-marker.md'))).toBe(false)
    expect(log).not.toHaveBeenCalledWith('PHASE_0_COMPLETE')
  })
})
