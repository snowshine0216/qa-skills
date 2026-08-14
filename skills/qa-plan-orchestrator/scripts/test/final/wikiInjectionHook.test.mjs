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
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { validateRecord } from '../../../../../lib/run-trace/schema.mjs'

const injectKnowledge = vi.fn()
vi.mock('../../../../strategy-knowledge/scripts/lib/compile/knowledgeInjector.mjs', () => ({
  get injectKnowledge() { return injectKnowledge },
}))

const { runWikiInjectionHook, WIKI_INJECTION_STEP } = await import('../../lib/final/wikiInjectionHook.mjs')

const newRunDir = () => mkdtempSync(join(tmpdir(), 'wiki-hook-'))

function readTrace(runDir) {
  const path = join(runDir, 'trace.jsonl')
  if (!existsSync(path)) return []
  return readFileSync(path, 'utf8').trim().split('\n').filter(Boolean).map((line) => JSON.parse(line))
}

const buildState = () => ({ run: {}, task: {} })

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
})
