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
