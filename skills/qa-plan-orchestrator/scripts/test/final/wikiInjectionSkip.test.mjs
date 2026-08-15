import { describe, expect, it, beforeEach, afterEach, vi } from 'vitest'
import { mkdirSync, mkdtempSync, readFileSync, rmSync, existsSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import {
  WIKI_INJECTION_STEP,
  handleWikiInjectionResult,
  isForcedCompile,
} from '../../lib/final/wikiInjectionHook.mjs'

let runDir, logs

beforeEach(() => {
  runDir = mkdtempSync(join(tmpdir(), 'wiki-skip-'))
  mkdirSync(join(runDir, 'context'), { recursive: true })
  writeFileSync(join(runDir, 'task.json'), JSON.stringify({ feature_id: 'BCIN-8194' }))
  writeFileSync(join(runDir, 'run.json'), '{}')
  logs = []
  vi.spyOn(console, 'log').mockImplementation((m) => logs.push(String(m)))
})

afterEach(() => {
  vi.restoreAllMocks()
  rmSync(runDir, { recursive: true, force: true })
})

const traceStep = () => {
  const path = join(runDir, 'trace.jsonl')
  if (!existsSync(path)) return null
  return readFileSync(path, 'utf8').trim().split('\n').filter(Boolean)
    .map((l) => JSON.parse(l))
    .find((r) => r.name === WIKI_INJECTION_STEP)
}

describe('isForcedCompile', () => {
  it('is off unless explicitly set to true', () => {
    expect(isForcedCompile({})).toBe(false)
    expect(isForcedCompile({ FQPO_FORCE_WIKI_COMPILE: '' })).toBe(false)
    expect(isForcedCompile({ FQPO_FORCE_WIKI_COMPILE: 'false' })).toBe(false)
  })

  it('is on for true, case- and space-insensitively', () => {
    expect(isForcedCompile({ FQPO_FORCE_WIKI_COMPILE: 'true' })).toBe(true)
    expect(isForcedCompile({ FQPO_FORCE_WIKI_COMPILE: ' TRUE ' })).toBe(true)
  })
})

describe('handleWikiInjectionResult — the skip branch', () => {
  const skipped = {
    compiled: false,
    skipped: true,
    reason: 'article_already_current: article lessons-BCIN-8194 already covers qa-plan-orchestrator/BCIN-8194 and no collected raw file has changed since it was written',
    articleSlug: 'lessons-BCIN-8194',
    articlePath: 'operational/lessons-BCIN-8194.md',
  }

  it('logs WHICH article and WHY, not merely that it skipped', async () => {
    await handleWikiInjectionResult(skipped, { featureId: 'BCIN-8194', runDir })

    const text = logs.join('\n')
    expect(text).toContain('Compile skipped')
    expect(text).toContain('lessons-BCIN-8194')
    expect(text).toContain('no collected raw file has changed')
  })

  it('records a traced step whose reason leads with the outcome code', async () => {
    await handleWikiInjectionResult(skipped, { featureId: 'BCIN-8194', runDir })

    const step = traceStep()
    expect(step.status).toBe('skipped')
    expect(step.reason.startsWith('article_already_current:')).toBe(true)
  })

  // A skip is a terminal state, like compiled — not a pause. Emitting
  // SPAWN_MANIFEST here would send the orchestrator to dispatch a compile the
  // gate just decided was unnecessary.
  it('does not emit a spawn manifest', async () => {
    await handleWikiInjectionResult(skipped, { featureId: 'BCIN-8194', runDir })

    expect(logs.join('\n')).not.toContain('SPAWN_MANIFEST')
  })

  it('clears any pending compile marker and records the article that stands', async () => {
    const state = {
      taskPath: join(runDir, 'task.json'),
      runPath: join(runDir, 'run.json'),
      task: { feature_id: 'BCIN-8194' },
      run: { wiki_pending_llm_output_file: '/stale/llm.md' },
    }

    await handleWikiInjectionResult(skipped, { featureId: 'BCIN-8194', runDir, state })

    const persisted = JSON.parse(readFileSync(join(runDir, 'run.json'), 'utf8'))
    expect(persisted.wiki_generation.status).toBe('skipped')
    expect(persisted.wiki_generation.canonical_article_path).toBe('operational/lessons-BCIN-8194.md')
    expect(persisted.wiki_pending_llm_output_file).toBeNull()
    expect(persisted.wiki_compiled_article_path).toBe('operational/lessons-BCIN-8194.md')
  })

  it('records the compiled branch as terminal hook evidence', async () => {
    const articlePath = join(runDir, 'operational', 'x.md')
    mkdirSync(join(runDir, 'operational'), { recursive: true })
    writeFileSync(articlePath, '# Compiled article\n')
    await handleWikiInjectionResult(
      { compiled: true, articlePath },
      { featureId: 'BCIN-8194', runDir },
    )

    expect(logs.join('\n')).toContain('Knowledge compiled')
    expect(traceStep()).toMatchObject({ name: WIKI_INJECTION_STEP, status: 'ok', reason: 'compiled' })
  })
})
