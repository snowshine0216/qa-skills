// S10 finding #3. The post-finalization wiki hook used to be an anonymous
// block inside cli/phaseDispatch.mjs's phase7 branch, which is why --refine
// — a second, complete finalization path — ran none of it. This module is the
// shared implementation both paths now call.
//
// It also closes the one catch S4 deliberately left alone
// (phaseDispatch.mjs:108): the import-failure fallback swallowed the reason
// the injector could not be loaded and printed a generic advisory instead. S4
// skipped it because S10 rewires this exact surface; instrumenting it first
// would have instrumented code that no longer exists.
import { describe, it, expect, vi, afterEach } from 'vitest'
import { existsSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { validateRecord } from '../../../../../lib/run-trace/schema.mjs'

const injectKnowledge = vi.fn()
vi.mock('../../../../strategy-knowledge/scripts/lib/compile/knowledgeInjector.mjs', () => ({
  get injectKnowledge() { return injectKnowledge },
}))

const { handleWikiInjectionResult, runWikiInjectionHook, WIKI_INJECTION_STEP } = await import('../../lib/final/wikiInjectionHook.mjs')
const { OrchestratorSpawnSignal } = await import('../../lib/spawnAgents.mjs')

const newRunDir = () => mkdtempSync(join(tmpdir(), 'wiki-hook-'))

function readTrace(runDir) {
  const path = join(runDir, 'trace.jsonl')
  if (!existsSync(path)) return []
  return readFileSync(path, 'utf8').trim().split('\n').filter(Boolean).map((line) => JSON.parse(line))
}

const buildState = () => ({ run: {}, task: {} })

function writeLegacyCompileManifest(path, outputFile, task = 'Compile the collected QA evidence.') {
  writeFileSync(path, `${JSON.stringify({
    requests: [{
      openclaw: {
        agentName: 'qa-wiki-compiler',
        args: { label: 'wiki-compile', task, output_file: outputFile, output_format: 'markdown' },
      },
    }],
  }, null, 2)}\n`)
}

describe('runWikiInjectionHook', () => {
  afterEach(() => {
    vi.clearAllMocks()
    vi.unstubAllEnvs()
    vi.restoreAllMocks()
  })

  it('skips injection entirely in eval mode', async () => {
    const runDir = newRunDir()
    try {
      vi.stubEnv('EVAL_FIXTURES_DIR', '/some/fixtures')
      await runWikiInjectionHook({ featureId: 'BCIN-1', runDir, state: buildState(), phaseId: 'phase7' })
      expect(injectKnowledge).not.toHaveBeenCalled()
    } finally {
      rmSync(runDir, { recursive: true, force: true })
    }
  })

  it('calls injectKnowledge with the orchestrator source, feature id and run dir', async () => {
    const runDir = newRunDir()
    try {
      injectKnowledge.mockResolvedValue({ compiled: false, reason: 'no-files-collected' })
      await runWikiInjectionHook({ featureId: 'BCIN-1', runDir, state: buildState(), phaseId: 'phase7' })
      expect(injectKnowledge).toHaveBeenCalledWith('qa-plan-orchestrator', 'BCIN-1', runDir, {
        sourceRunDir: runDir, force: false, rawDir: join(runDir, '.staging', 'wiki'),
      })
    } finally {
      rmSync(runDir, { recursive: true, force: true })
    }
  })

  // Load-bearing since S0 made runs run-scoped: without sourceRunDir the
  // collector scans output/<source>/<key>/, which now holds only `latest` and
  // `runs`, and the hook is silently inert on every feature.
  it('names the run dir as the collection source', async () => {
    const runDir = newRunDir()
    try {
      injectKnowledge.mockResolvedValue({ compiled: false, reason: 'no-files-collected' })
      await runWikiInjectionHook({ featureId: 'BCIN-1', runDir, state: buildState(), phaseId: 'phase7' })
      expect(injectKnowledge.mock.calls[0][3].sourceRunDir).toBe(runDir)
    } finally {
      rmSync(runDir, { recursive: true, force: true })
    }
  })

  it('passes the force flag through, so --force-wiki-compile reaches the skip gate', async () => {
    const runDir = newRunDir()
    const prev = process.env.FQPO_FORCE_WIKI_COMPILE
    process.env.FQPO_FORCE_WIKI_COMPILE = 'true'
    try {
      injectKnowledge.mockResolvedValue({ compiled: false, reason: 'no-files-collected' })
      await runWikiInjectionHook({ featureId: 'BCIN-1', runDir, state: buildState(), phaseId: 'phase7' })
      expect(injectKnowledge.mock.calls[0][3].force).toBe(true)
    } finally {
      if (prev === undefined) delete process.env.FQPO_FORCE_WIKI_COMPILE
      else process.env.FQPO_FORCE_WIKI_COMPILE = prev
      rmSync(runDir, { recursive: true, force: true })
    }
  })

  it('threads a pending llm output file back in on resume', async () => {
    const runDir = newRunDir()
    try {
      injectKnowledge.mockResolvedValue({ compiled: true, articlePath: '/k/a.md' })
      const state = buildState()
      state.run.wiki_pending_llm_output_file = '/raw/llm_compile_output.md'
      await runWikiInjectionHook({ featureId: 'BCIN-1', runDir, state, phaseId: 'phase7' })
      expect(injectKnowledge).toHaveBeenCalledWith(
        'qa-plan-orchestrator', 'BCIN-1', runDir,
        {
          sourceRunDir: runDir,
          force: false,
          rawDir: join(runDir, '.staging', 'wiki'),
          llmOutputFile: '/raw/llm_compile_output.md',
        },
      )
    } finally {
      rmSync(runDir, { recursive: true, force: true })
    }
  })

  it('relays a pending legacy compiler request through a canonical QPO manifest', async () => {
    const runDir = newRunDir()
    const outputFile = join(runDir, 'external', 'llm_compile_output.md')
    const legacyManifestPath = join(runDir, 'spawn_manifest_compile.json')
    const canonicalManifestPath = join(runDir, '.orch-phase7-wiki-compile-manifest.json')
    const relayIdentity = { campaign: 'golden-backtest-v1', case_id: 'BCVE-6124', lane: 'unified', trial: 1, attempt: 1 }
    try {
      writeLegacyCompileManifest(legacyManifestPath, outputFile)
      vi.stubEnv('QPO_RELAY_IDENTITY', JSON.stringify(relayIdentity))
      vi.spyOn(process.stdout, 'write').mockImplementation(() => true)
      vi.spyOn(process, 'exit').mockImplementation(() => { throw new Error('legacy process.exit called') })

      let signal
      try {
        await handleWikiInjectionResult(
          { pending: true, manifestPath: legacyManifestPath, llmOutputFile: outputFile },
          { featureId: 'BCVE-6124', runDir, phaseId: 'phase7' },
        )
      } catch (error) { signal = error }

      expect(signal).toBeInstanceOf(OrchestratorSpawnSignal)
      expect(signal.manifestPath).toBe(canonicalManifestPath)
      expect(JSON.parse(readFileSync(canonicalManifestPath, 'utf8'))).toMatchObject({
        qpo_run_dir: realpathSync(runDir),
        status: 'pending',
        identity: relayIdentity,
        requests: [{ dispatch: { agentName: 'qa-wiki-compiler', args: { task: 'Compile the collected QA evidence.', output_file: outputFile } } }],
      })
      expect(readTrace(runDir)).toContainEqual(expect.objectContaining({
        kind: 'llm', lifecycle: 'dispatched', manifest_path: canonicalManifestPath,
      }))
    } finally {
      rmSync(runDir, { recursive: true, force: true })
    }
  })

  it('closes the canonical compiler call before compiling its resumed output', async () => {
    const runDir = newRunDir()
    const outputFile = join(runDir, 'llm_compile_output.md')
    const legacyManifestPath = join(runDir, 'spawn_manifest_compile.json')
    const canonicalManifestPath = join(runDir, '.orch-phase7-wiki-compile-manifest.json')
    try {
      writeLegacyCompileManifest(legacyManifestPath, outputFile)
      writeFileSync(outputFile, '# Compiled wiki article\n')
      injectKnowledge.mockResolvedValue({ compiled: false, reason: 'no-files-collected' })
      const state = buildState()
      state.run.wiki_pending_llm_output_file = outputFile
      state.run.wiki_pending_manifest_path = legacyManifestPath

      await runWikiInjectionHook({ featureId: 'BCVE-6124', runDir, state, phaseId: 'phase7' })

      expect(injectKnowledge).toHaveBeenCalledWith(
        'qa-plan-orchestrator', 'BCVE-6124', runDir,
        {
          sourceRunDir: runDir,
          force: false,
          rawDir: join(runDir, '.staging', 'wiki'),
          llmOutputFile: outputFile,
        },
      )
      expect(readTrace(runDir)).toContainEqual(expect.objectContaining({
        kind: 'llm', lifecycle: 'completed', manifest_path: canonicalManifestPath,
      }))
    } finally {
      rmSync(runDir, { recursive: true, force: true })
    }
  })

  it('records a failed step naming the error when the injector module cannot be loaded', async () => {
    const runDir = newRunDir()
    try {
      injectKnowledge.mockImplementation(() => { throw new Error('injector exploded') })
      const logged = []
      vi.spyOn(console, 'log').mockImplementation((...args) => { logged.push(args.join(' ')) })

      await runWikiInjectionHook({ featureId: 'BCIN-1', runDir, state: buildState(), phaseId: 'phase7' })

      const steps = readTrace(runDir).filter((r) => r.kind === 'step' && r.name === WIKI_INJECTION_STEP)
      expect(steps).toHaveLength(1)
      expect(steps[0].status).toBe('failed')
      expect(steps[0].reason).toMatch(/injector exploded/)
      expect(validateRecord(steps[0])).toEqual([])
      // still non-fatal: the operator keeps the manual fallback
      expect(logged.join('\n')).toMatch(/strategy-knowledge/)
    } finally {
      rmSync(runDir, { recursive: true, force: true })
    }
  })

  it('never throws when the injector fails — finalization must not be undone by the hook', async () => {
    const runDir = newRunDir()
    try {
      injectKnowledge.mockImplementation(() => { throw new Error('boom') })
      vi.spyOn(console, 'log').mockImplementation(() => {})
      await expect(
        runWikiInjectionHook({ featureId: 'BCIN-1', runDir, state: buildState(), phaseId: 'phase7' }),
      ).resolves.toBeUndefined()
    } finally {
      rmSync(runDir, { recursive: true, force: true })
    }
  })

  it('stamps the compiled article path onto run state', async () => {
    const runDir = newRunDir()
    try {
      mkdirSync(join(runDir, 'context'), { recursive: true })
      const articlePath = join(runDir, 'canonical-article.md')
      writeFileSync(articlePath, '# Compiled article\n')
      injectKnowledge.mockResolvedValue({ compiled: true, articlePath })
      const state = buildState()
      state.feature_id = 'BCIN-1'
      vi.spyOn(console, 'log').mockImplementation(() => {})
      await runWikiInjectionHook({ featureId: 'BCIN-1', runDir, state, phaseId: 'phase7' })
      expect(state.run.wiki_generation.status).toBe('compiled')
      expect(state.run.wiki_generation.canonical_article_path).toBe(articlePath)
      expect(state.run.wiki_generation.article_snapshot_path).toBe('context/wiki_article_BCIN-1.md')
      expect(state.run.wiki_compiled_article_path).toBe(articlePath)
      expect(state.run.wiki_pending_llm_output_file).toBeNull()
    } finally {
      rmSync(runDir, { recursive: true, force: true })
    }
  })

  it('persists confined pending paths and absolute wiki_pending_* together', async () => {
    const runDir = newRunDir()
    const rawDir = join(runDir, '.staging', 'wiki', 'qa-plan-orchestrator', 'BCIN-1')
    mkdirSync(rawDir, { recursive: true })
    const outputFile = join(rawDir, 'llm_compile_output.md')
    const legacyManifestPath = join(rawDir, 'spawn_manifest_compile.json')
    writeFileSync(join(runDir, 'task.json'), '{}')
    writeFileSync(join(runDir, 'run.json'), '{}')
    writeLegacyCompileManifest(legacyManifestPath, outputFile)
    const state = {
      ...buildState(),
      taskPath: join(runDir, 'task.json'),
      runPath: join(runDir, 'run.json'),
    }
    try {
      await expect(handleWikiInjectionResult(
        { pending: true, manifestPath: legacyManifestPath, llmOutputFile: outputFile },
        { state, featureId: 'BCIN-1', runDir, phaseId: 'phase7' },
      )).rejects.toBeInstanceOf(OrchestratorSpawnSignal)

      expect(state.run.wiki_generation.status).toBe('pending')
      expect(state.run.wiki_generation.manifest_path).toBe(
        '.staging/wiki/qa-plan-orchestrator/BCIN-1/spawn_manifest_compile.json',
      )
      expect(state.run.wiki_generation.llm_output_path).toBe(
        '.staging/wiki/qa-plan-orchestrator/BCIN-1/llm_compile_output.md',
      )
      expect(state.run.wiki_pending_manifest_path).toBe(legacyManifestPath)
      expect(state.run.wiki_pending_llm_output_file).toBe(outputFile)
    } finally {
      rmSync(runDir, { recursive: true, force: true })
    }
  })

  it('relays a confined-only pending resume without wiki_pending_* and does not stamp failed', async () => {
    const runDir = newRunDir()
    const rawDir = join(runDir, '.staging', 'wiki', 'qa-plan-orchestrator', 'BCIN-1')
    mkdirSync(rawDir, { recursive: true })
    const outputFile = join(rawDir, 'llm_compile_output.md')
    const legacyManifestPath = join(rawDir, 'spawn_manifest_compile.json')
    const canonicalManifestPath = join(runDir, '.orch-phase7-wiki-compile-manifest.json')
    writeFileSync(join(runDir, 'task.json'), '{}')
    writeFileSync(join(runDir, 'run.json'), '{}')
    writeLegacyCompileManifest(legacyManifestPath, outputFile)
    const state = {
      ...buildState(),
      taskPath: join(runDir, 'task.json'),
      runPath: join(runDir, 'run.json'),
    }
    try {
      await expect(handleWikiInjectionResult(
        { pending: true, manifestPath: legacyManifestPath, llmOutputFile: outputFile },
        { state, featureId: 'BCIN-1', runDir, phaseId: 'phase7' },
      )).rejects.toBeInstanceOf(OrchestratorSpawnSignal)

      delete state.run.wiki_pending_manifest_path
      delete state.run.wiki_pending_llm_output_file
      expect(state.run.wiki_generation.status).toBe('pending')
      expect(state.run.wiki_pending_manifest_path).toBeUndefined()
      expect(state.run.wiki_pending_llm_output_file).toBeUndefined()

      let resumeSignal
      try {
        await runWikiInjectionHook({ featureId: 'BCIN-1', runDir, state, phaseId: 'phase7' })
      } catch (error) {
        resumeSignal = error
      }

      expect(resumeSignal).toBeInstanceOf(OrchestratorSpawnSignal)
      expect(resumeSignal.manifestPath).toBe(canonicalManifestPath)
      expect(injectKnowledge).not.toHaveBeenCalled()
      expect(state.run.wiki_generation.status).toBe('pending')
      expect(state.run.wiki_generation.status).not.toBe('failed')
    } finally {
      rmSync(runDir, { recursive: true, force: true })
    }
  })

  it('closes then injects a confined-only pending resume when the output already exists', async () => {
    const runDir = newRunDir()
    const rawDir = join(runDir, '.staging', 'wiki', 'qa-plan-orchestrator', 'BCIN-1')
    mkdirSync(rawDir, { recursive: true })
    const outputFile = join(rawDir, 'llm_compile_output.md')
    const legacyManifestPath = join(rawDir, 'spawn_manifest_compile.json')
    const canonicalManifestPath = join(runDir, '.orch-phase7-wiki-compile-manifest.json')
    writeFileSync(join(runDir, 'task.json'), '{}')
    writeFileSync(join(runDir, 'run.json'), '{}')
    writeLegacyCompileManifest(legacyManifestPath, outputFile)
    injectKnowledge.mockResolvedValue({ compiled: false, reason: 'no-files-collected' })
    const state = {
      ...buildState(),
      taskPath: join(runDir, 'task.json'),
      runPath: join(runDir, 'run.json'),
    }
    try {
      await expect(handleWikiInjectionResult(
        { pending: true, manifestPath: legacyManifestPath, llmOutputFile: outputFile },
        { state, featureId: 'BCIN-1', runDir, phaseId: 'phase7' },
      )).rejects.toBeInstanceOf(OrchestratorSpawnSignal)

      writeFileSync(outputFile, '# Compiled wiki article\n')
      delete state.run.wiki_pending_manifest_path
      delete state.run.wiki_pending_llm_output_file

      await runWikiInjectionHook({ featureId: 'BCIN-1', runDir, state, phaseId: 'phase7' })

      expect(injectKnowledge).toHaveBeenCalledWith(
        'qa-plan-orchestrator', 'BCIN-1', runDir,
        {
          sourceRunDir: runDir,
          force: false,
          rawDir: join(runDir, '.staging', 'wiki'),
          llmOutputFile: outputFile,
        },
      )
      expect(readTrace(runDir)).toContainEqual(expect.objectContaining({
        kind: 'llm', lifecycle: 'completed', manifest_path: canonicalManifestPath,
      }))
      expect(state.run.wiki_generation.status).not.toBe('failed')
    } finally {
      rmSync(runDir, { recursive: true, force: true })
    }
  })

  it('does not persist compiled when compile returns no article bytes', async () => {
    const runDir = newRunDir()
    try {
      injectKnowledge.mockResolvedValue({ compiled: true, articlePath: join(runDir, 'missing-article.md') })
      const state = buildState()
      state.feature_id = 'BCIN-1'
      vi.spyOn(console, 'log').mockImplementation(() => {})
      await runWikiInjectionHook({ featureId: 'BCIN-1', runDir, state, phaseId: 'phase7' })
      expect(state.run.wiki_generation.status).toBe('failed')
      expect(state.run.wiki_generation.error).toMatch(/no article bytes/i)
      expect(state.run.wiki_generation.article_snapshot_path).toBeNull()
    } finally {
      rmSync(runDir, { recursive: true, force: true })
    }
  })

  it.each([
    ['invalid JSON', (manifestPath) => { writeFileSync(manifestPath, '{not-json') }],
    ['a missing file', () => {}],
    ['a manifest that is not one named qa-wiki-compiler request', (manifestPath) => {
      writeFileSync(manifestPath, JSON.stringify({ requests: [] }))
    }],
  ])('does not rewrite %s as OrchestratorSpawnSignal', async (_label, writeManifest) => {
    const runDir = newRunDir()
    const rawDir = join(runDir, '.staging', 'wiki', 'qa-plan-orchestrator', 'BCIN-1')
    mkdirSync(rawDir, { recursive: true })
    writeFileSync(join(runDir, 'task.json'), '{}')
    writeFileSync(join(runDir, 'run.json'), '{}')
    const manifestPath = join(rawDir, 'spawn_manifest_compile.json')
    writeManifest(manifestPath)
    const state = {
      ...buildState(),
      taskPath: join(runDir, 'task.json'),
      runPath: join(runDir, 'run.json'),
    }
    state.run.wiki_generation = {
      status: 'pending',
      manifest_path: '.staging/wiki/qa-plan-orchestrator/BCIN-1/spawn_manifest_compile.json',
      llm_output_path: '.staging/wiki/qa-plan-orchestrator/BCIN-1/llm_compile_output.md',
    }
    vi.spyOn(console, 'log').mockImplementation(() => {})
    try {
      await expect(runWikiInjectionHook({
        featureId: 'BCIN-1', runDir, state, phaseId: 'phase7',
      })).resolves.toBeUndefined()
      expect(state.run.wiki_generation.status).toBe('failed')
    } finally {
      rmSync(runDir, { recursive: true, force: true })
    }
  })

  it('retries injectKnowledge on resume after a failed compile', async () => {
    const runDir = newRunDir()
    mkdirSync(join(runDir, 'context'), { recursive: true })
    const articlePath = join(runDir, 'canonical-article.md')
    writeFileSync(articlePath, '# Compiled article\n')
    const state = buildState()
    state.feature_id = 'BCIN-1'
    vi.spyOn(console, 'log').mockImplementation(() => {})
    try {
      injectKnowledge.mockResolvedValue({ compiled: false, error: 'compile refused' })
      await runWikiInjectionHook({ featureId: 'BCIN-1', runDir, state, phaseId: 'phase7' })
      expect(state.run.wiki_generation.status).toBe('failed')

      injectKnowledge.mockResolvedValue({ compiled: true, articlePath })
      await runWikiInjectionHook({ featureId: 'BCIN-1', runDir, state, phaseId: 'phase7' })
      expect(injectKnowledge).toHaveBeenCalledTimes(2)
      expect(state.run.wiki_generation.status).toBe('compiled')
    } finally {
      rmSync(runDir, { recursive: true, force: true })
    }
  })

  it('retries a skipped compile when FQPO_FORCE_WIKI_COMPILE is true', async () => {
    const runDir = newRunDir()
    mkdirSync(join(runDir, 'context'), { recursive: true })
    const articlePath = join(runDir, 'canonical-article.md')
    writeFileSync(articlePath, '# Compiled article\n')
    const state = buildState()
    state.feature_id = 'BCIN-1'
    vi.spyOn(console, 'log').mockImplementation(() => {})
    try {
      injectKnowledge.mockResolvedValue({
        compiled: false,
        skipped: true,
        reason: 'article_already_current: lessons-BCIN-1',
        articlePath: 'operational/lessons-BCIN-1.md',
      })
      await runWikiInjectionHook({ featureId: 'BCIN-1', runDir, state, phaseId: 'phase7' })
      expect(state.run.wiki_generation.status).toBe('skipped')

      injectKnowledge.mockClear()
      injectKnowledge.mockResolvedValue({ compiled: true, articlePath })
      vi.stubEnv('FQPO_FORCE_WIKI_COMPILE', 'true')
      await runWikiInjectionHook({ featureId: 'BCIN-1', runDir, state, phaseId: 'phase7' })
      expect(injectKnowledge).toHaveBeenCalledTimes(1)
      expect(injectKnowledge.mock.calls[0][3].force).toBe(true)
      expect(state.run.wiki_generation.status).toBe('compiled')
    } finally {
      rmSync(runDir, { recursive: true, force: true })
    }
  })
})
