import { mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync, existsSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { OrchestratorSpawnSignal } from '../../lib/spawnAgents.mjs'

const TEST_DIR = dirname(fileURLToPath(import.meta.url))
const PUBLICATION_FIXTURE_PLAN = readFileSync(
  join(TEST_DIR, '..', 'fixtures', 'publication', 'qa_plan_final.md'), 'utf8',
)
const SENTINEL_SECRET = 'SENTINEL_APP_SECRET_abc'
const SENTINEL_APP_ID = 'SENTINEL_APP_ID_xyz'
const FEATURE_ID = 'BCIN-WIKI-RESUME'
const ARTICLE = [
  '---',
  'title: Library SQL View Save Plan Recovery',
  'type: operational',
  'status: draft',
  '---',
  '',
  '# Library SQL View Save Plan Recovery',
  '',
  '- compiled on resume',
].join('\n')

const injectKnowledge = vi.fn()
const notifyFeishu = vi.fn()
const notifyTeams = vi.fn()

vi.mock('../../../../strategy-knowledge/scripts/lib/compile/knowledgeInjector.mjs', () => ({
  get injectKnowledge() { return injectKnowledge },
}))
vi.mock('../../lib/notify/notify.mjs', () => ({
  get notifyFeishu() { return notifyFeishu },
  get notifyTeams() { return notifyTeams },
}))

const { dispatchPhase } = await import('../../lib/cli/phaseDispatch.mjs')
const { handleWikiInjectionResult } = await import('../../lib/final/wikiInjectionHook.mjs')
const { mapLegacyWikiFields } = await import('../../lib/final/wikiGenerationState.mjs')

function seedRunDir({
  featureId = FEATURE_ID,
  finalizedAt = null,
  wikiPendingLlm = null,
  wikiPendingManifest = null,
} = {}) {
  const runDir = mkdtempSync(join(tmpdir(), 'fqpo-phase7-wiki-resume-'))
  mkdirSync(join(runDir, 'context'), { recursive: true })
  mkdirSync(join(runDir, 'drafts'), { recursive: true })
  writeFileSync(join(runDir, 'drafts', 'qa_plan_phase6_r1.md'), PUBLICATION_FIXTURE_PLAN)
  writeFileSync(join(runDir, 'context', `request_fulfillment_${featureId}.json`), JSON.stringify({ requirements: [] }))
  writeFileSync(join(runDir, 'context', `jira_issue_${featureId}.md`), '# Jira Issue\n\nSummary: wiki resume fixture\n')
  writeFileSync(join(runDir, 'coverage_spine.json'), JSON.stringify({ dimensions: [] }))
  writeFileSync(join(runDir, 'task.json'), JSON.stringify({
    feature_id: featureId,
    primary_feature_id: featureId,
    run_key: 'wiki-resume',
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
    created_at: new Date().toISOString(),
    updated_at: new Date().toISOString(),
  }, null, 2))
  writeFileSync(join(runDir, 'run.json'), JSON.stringify({
    run_key: 'wiki-resume',
    wiki_knowledge_slugs: [],
    blocking_issues: [],
    advisories: [],
    bypass_audit_log: [],
    spawn_history: [],
    finalized_at: finalizedAt,
    wiki_pending_llm_output_file: wikiPendingLlm,
    wiki_pending_manifest_path: wikiPendingManifest,
    updated_at: new Date().toISOString(),
  }, null, 2))
  return runDir
}

function readRun(runDir) {
  return JSON.parse(readFileSync(join(runDir, 'run.json'), 'utf8'))
}

function readTask(runDir) {
  return JSON.parse(readFileSync(join(runDir, 'task.json'), 'utf8'))
}

function readTrace(runDir) {
  const path = join(runDir, 'trace.jsonl')
  if (!existsSync(path)) return []
  return readFileSync(path, 'utf8').trim().split('\n').filter(Boolean).map((line) => JSON.parse(line))
}

function archives(runDir) {
  return readdirSync(runDir).filter((name) => /^qa_plan_final_\d{8}_\d{6}Z\.md$/.test(name))
}

function writeWikiCompileManifest(manifestPath, outputFile, task = 'Compile the collected QA evidence.') {
  writeFileSync(manifestPath, JSON.stringify({
    requests: [{
      openclaw: {
        agentName: 'qa-wiki-compiler',
        args: { label: 'wiki-compile', task, output_file: outputFile, output_format: 'markdown' },
      },
    }],
  }))
}

function pendingResult(runDir, featureId = FEATURE_ID) {
  const rawDir = join(runDir, '.staging', 'wiki', 'qa-plan-orchestrator', featureId)
  mkdirSync(rawDir, { recursive: true })
  const manifestPath = join(rawDir, 'spawn_manifest_compile.json')
  const llmOutputFile = join(rawDir, 'llm_compile_output.md')
  writeWikiCompileManifest(manifestPath, llmOutputFile)
  return { compiled: false, pending: true, manifestPath, llmOutputFile }
}

function compiledResult(sandbox, featureId = FEATURE_ID) {
  const articlePath = join(sandbox, 'knowledge', 'operational', `library-sql-${featureId}.md`)
  mkdirSync(dirname(articlePath), { recursive: true })
  writeFileSync(articlePath, ARTICLE)
  return { compiled: true, articlePath }
}

afterEach(() => {
  vi.clearAllMocks()
  vi.unstubAllEnvs()
  vi.restoreAllMocks()
})

describe('handleWikiInjectionResult pending-first-pass', () => {
  it('emits one manifest via OrchestratorSpawnSignal and never process.exit or extra pause writes', async () => {
    const runDir = seedRunDir()
    const exitSpy = vi.spyOn(process, 'exit').mockImplementation(() => {})
    const logs = []
    vi.spyOn(console, 'log').mockImplementation((message) => { logs.push(String(message)) })
    const result = pendingResult(runDir)
    const state = {
      taskPath: join(runDir, 'task.json'),
      runPath: join(runDir, 'run.json'),
      task: readTask(runDir),
      run: readRun(runDir),
    }
    try {
      await expect(handleWikiInjectionResult(result, {
        state, featureId: FEATURE_ID, runDir, phaseId: 'phase7',
      })).rejects.toBeInstanceOf(OrchestratorSpawnSignal)

      const persisted = readRun(runDir)
      expect(persisted.wiki_generation.status).toBe('pending')
      expect(persisted.wiki_generation.manifest_path).toBe(
        `.staging/wiki/qa-plan-orchestrator/${FEATURE_ID}/spawn_manifest_compile.json`,
      )
      expect(exitSpy).not.toHaveBeenCalled()
      expect(logs.join('\n')).not.toContain('SPAWN_MANIFEST')
      expect(readTrace(runDir).filter((row) => row.name === 'spawn_pause')).toEqual([])
    } finally {
      rmSync(runDir, { recursive: true, force: true })
    }
  })
})

describe('Phase 7 wiki resume', () => {
  it('pauses once, resumes without re-promoting, snapshots the article, and finalizes', async () => {
    const runDir = seedRunDir()
    const knowledgeRoot = mkdtempSync(join(tmpdir(), 'wiki-kb-'))
    const transcript = []
    vi.spyOn(console, 'log').mockImplementation((message) => { transcript.push(String(message)) })
    notifyFeishu.mockRejectedValue(new Error(
      `Feishu send failed: Request failed with status code 400 config=${JSON.stringify({
        headers: { Authorization: `Bearer ${SENTINEL_SECRET}` },
        data: { app_id: SENTINEL_APP_ID, app_secret: SENTINEL_SECRET },
      })}`,
    ))

    try {
      injectKnowledge.mockImplementation(async () => pendingResult(runDir))
      const first = await dispatchPhase('phase7', FEATURE_ID, runDir, false).then(
        () => { throw new Error('expected OrchestratorSpawnSignal') },
        (error) => error,
      )
      expect(first).toBeInstanceOf(OrchestratorSpawnSignal)
      expect(injectKnowledge).toHaveBeenCalledTimes(1)
      expect(injectKnowledge.mock.calls[0][3].rawDir).toBe(join(runDir, '.staging', 'wiki'))

      const pendingRun = readRun(runDir)
      expect(pendingRun.finalized_at).toBeNull()
      expect(pendingRun.phase7_core_completed_at).toMatch(/^\d{4}-\d{2}-\d{2}T/)
      expect(pendingRun.plan_generated_at).toMatch(/^\d{4}-\d{2}-\d{2}T/)
      expect(pendingRun.wiki_generation.status).toBe('pending')
      expect(pendingRun.notification_pending.error).not.toContain(SENTINEL_SECRET)
      expect(pendingRun.notification_pending.error).not.toContain(SENTINEL_APP_ID)
      expect(readTask(runDir).overall_status).not.toBe('completed')
      expect(archives(runDir)).toEqual([])
      expect(readTrace(runDir).filter((row) => row.name === 'spawn_pause')).toHaveLength(1)
      expect(existsSync(join(runDir, 'qa_plan_final.md'))).toBe(true)

      const compiled = compiledResult(knowledgeRoot)
      const pending = pendingResult(runDir)
      writeFileSync(pending.llmOutputFile, ARTICLE)
      injectKnowledge.mockImplementation(async (_source, _key, _runDir, opts) => {
        expect(opts.llmOutputFile).toBe(pending.llmOutputFile)
        return compiled
      })
      notifyFeishu.mockClear()
      await dispatchPhase('phase7', FEATURE_ID, runDir, false)

      const compiledRun = readRun(runDir)
      expect(compiledRun.wiki_generation.status).toBe('compiled')
      expect(compiledRun.wiki_generation.article_snapshot_path).toBe(`context/wiki_article_${FEATURE_ID}.md`)
      expect(compiledRun.wiki_generation.article_title).toBe('Library SQL View Save Plan Recovery')
      expect(compiledRun.finalized_at).toMatch(/^\d{4}-\d{2}-\d{2}T/)
      expect(readTask(runDir).overall_status).toBe('completed')
      expect(archives(runDir)).toEqual([])
      expect(notifyFeishu).not.toHaveBeenCalled()
      expect(existsSync(join(runDir, 'context', `wiki_article_${FEATURE_ID}.md`))).toBe(true)
      expect(readFileSync(join(runDir, 'context', `wiki_article_${FEATURE_ID}.md`), 'utf8')).toBe(ARTICLE)
      expect(readTrace(runDir).some((row) => row.kind === 'stage' && row.lifecycle === 'close' && row.stage === 'phase7')).toBe(true)

      const firstFinalizedAt = compiledRun.finalized_at
      injectKnowledge.mockClear()
      notifyFeishu.mockClear()
      await dispatchPhase('phase7', FEATURE_ID, runDir, false)
      expect(injectKnowledge).not.toHaveBeenCalled()
      expect(notifyFeishu).not.toHaveBeenCalled()
      expect(archives(runDir)).toEqual([])
      expect(readRun(runDir).finalized_at).toBe(firstFinalizedAt)

      const transcriptText = [
        '=== first pass ===',
        `signal: ${first.manifestPath}`,
        `wiki_status: ${pendingRun.wiki_generation.status}`,
        `finalized_at: ${pendingRun.finalized_at}`,
        `archives: ${archives(runDir).length}`,
        '=== resume ===',
        `wiki_status: ${compiledRun.wiki_generation.status}`,
        `snapshot: ${compiledRun.wiki_generation.article_snapshot_path}`,
        `finalized_at: ${compiledRun.finalized_at}`,
        `archives: ${archives(runDir).length}`,
        ...transcript,
      ].join('\n')
      expect(transcriptText).not.toContain(SENTINEL_SECRET)
      const evidenceDir = join(TEST_DIR, '..', '..', '..', '..', '..', 'output', 'playwright', 'error-dashboard-wiki-finalization', 's2')
      mkdirSync(evidenceDir, { recursive: true })
      writeFileSync(join(evidenceDir, 'phase7-wiki-resume-transcript.txt'), `${transcriptText}\n`)
    } finally {
      rmSync(runDir, { recursive: true, force: true })
      rmSync(knowledgeRoot, { recursive: true, force: true })
    }
  })

  it('recovers an already-finalized historical run without rewriting finalized_at', async () => {
    const knowledgeRoot = mkdtempSync(join(tmpdir(), 'wiki-legacy-'))
    const runDir = seedRunDir()
    const finalizedAt = '2026-08-12T07:18:04.000Z'
    const pending = pendingResult(runDir)
    writeFileSync(pending.llmOutputFile, ARTICLE)
    writeFileSync(join(runDir, 'run.json'), JSON.stringify({
      ...readRun(runDir),
      finalized_at: finalizedAt,
      wiki_pending_llm_output_file: pending.llmOutputFile,
      wiki_pending_manifest_path: pending.manifestPath,
    }, null, 2))
    writeFileSync(join(runDir, 'qa_plan_final.md'), '# already promoted\n')
    const compiled = compiledResult(knowledgeRoot)
    injectKnowledge.mockResolvedValue(compiled)
    notifyFeishu.mockResolvedValue(undefined)
    vi.spyOn(console, 'log').mockImplementation(() => {})

    try {
      await dispatchPhase('phase7', FEATURE_ID, runDir, false)
      const run = readRun(runDir)
      expect(run.finalized_at).toBe(finalizedAt)
      expect(run.wiki_generation.status).toBe('compiled')
      expect(run.wiki_generation.recovered_from_legacy_pending).toBe(true)
      expect(mapLegacyWikiFields(run).wiki_compiled_article_path).toBe(compiled.articlePath)
      expect(archives(runDir)).toEqual([])
      expect(injectKnowledge).toHaveBeenCalledTimes(1)
      expect(notifyFeishu).not.toHaveBeenCalled()
    } finally {
      rmSync(runDir, { recursive: true, force: true })
      rmSync(knowledgeRoot, { recursive: true, force: true })
    }
  })

  it('records a sanitized compile failure and still finalizes the QA plan', async () => {
    const runDir = seedRunDir()
    injectKnowledge.mockResolvedValue({
      compiled: false,
      error: `compile failed headers=${SENTINEL_SECRET}`,
      retryCommand: 'bash skills/strategy-knowledge/scripts/run.sh compile --source qa-plan-orchestrator --run BCIN-WIKI-RESUME',
    })
    notifyFeishu.mockResolvedValue(undefined)
    vi.spyOn(console, 'log').mockImplementation(() => {})

    try {
      await dispatchPhase('phase7', FEATURE_ID, runDir, false)
      const run = readRun(runDir)
      expect(existsSync(join(runDir, 'qa_plan_final.md'))).toBe(true)
      expect(run.wiki_generation.status).toBe('failed')
      expect(run.wiki_generation.error).not.toContain(SENTINEL_SECRET)
      expect(run.finalized_at).toMatch(/^\d{4}-\d{2}-\d{2}T/)
      expect(readTask(runDir).overall_status).toBe('completed')
    } finally {
      rmSync(runDir, { recursive: true, force: true })
    }
  })

  it('resumes compile from confined wiki_generation after wiki_pending_* are deleted', async () => {
    const runDir = seedRunDir()
    const knowledgeRoot = mkdtempSync(join(tmpdir(), 'wiki-confined-'))
    vi.spyOn(console, 'log').mockImplementation(() => {})
    notifyFeishu.mockResolvedValue(undefined)

    try {
      injectKnowledge.mockImplementation(async () => pendingResult(runDir))
      const first = await dispatchPhase('phase7', FEATURE_ID, runDir, false).then(
        () => { throw new Error('expected OrchestratorSpawnSignal') },
        (error) => error,
      )
      expect(first).toBeInstanceOf(OrchestratorSpawnSignal)

      const pendingRun = readRun(runDir)
      expect(pendingRun.wiki_generation.status).toBe('pending')
      const confinedLlm = join(runDir, pendingRun.wiki_generation.llm_output_path)
      delete pendingRun.wiki_pending_llm_output_file
      delete pendingRun.wiki_pending_manifest_path
      writeFileSync(join(runDir, 'run.json'), JSON.stringify(pendingRun, null, 2))

      const compiled = compiledResult(knowledgeRoot)
      writeFileSync(confinedLlm, ARTICLE)
      injectKnowledge.mockClear()
      injectKnowledge.mockImplementation(async (_source, _key, _runDir, opts) => {
        expect(opts.llmOutputFile).toBe(confinedLlm)
        return compiled
      })
      await dispatchPhase('phase7', FEATURE_ID, runDir, false)

      expect(injectKnowledge).toHaveBeenCalledTimes(1)
      expect(injectKnowledge.mock.calls[0][3].llmOutputFile).toBe(confinedLlm)
      expect(readRun(runDir).wiki_generation.status).toBe('compiled')
    } finally {
      rmSync(runDir, { recursive: true, force: true })
      rmSync(knowledgeRoot, { recursive: true, force: true })
    }
  })
})
