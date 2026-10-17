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
import { runPhase0 } from "../../lib/phase0/runPhase0.mjs"
import { reindexKnowledgeCatalog } from "../../lib/phase0/knowledgeRefresh.mjs"
import { retrieveWikiKnowledge } from "../../lib/phase0/wikiKnowledgeRetrieval.mjs"
import { frozenRuntimeDigest } from "../../lib/frozenEvidence/runtime.mjs"
import { jiraRuntimeProbeEnv } from "./fixtures/runtimeSetupProbe.mjs"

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
    vi.stubEnv('JIRA_CLI_SCRIPT', jiraRuntimeProbeEnv(runDir).JIRA_CLI_SCRIPT)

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
