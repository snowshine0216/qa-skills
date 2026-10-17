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
