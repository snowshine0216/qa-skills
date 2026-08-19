import { describe, it, expect } from 'vitest'
import { mkdtempSync, mkdirSync, writeFileSync, rmSync, existsSync, readFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { injectKnowledge } from '../../lib/compile/knowledgeInjector.mjs'
import { COMPILE_STAMP_BASENAME, digestRawContent } from '../../lib/compile/compileSkipContract.mjs'

// A real temp knowledge base with one collected raw file. Real dirs rather than
// mocks: the skip gate reads the catalog, the raw tree and the stamp sidecar,
// and mocking those would test the mock's agreement with itself.
function scaffold(prefix, { catalogEntries = [], rawFiles = { 'lessons.md': '# lessons\nfact' } } = {}) {
  const root = mkdtempSync(join(tmpdir(), prefix))
  const outputDir = join(root, 'output')
  const knowledgeDir = join(root, 'kb')
  const rawDir = join(knowledgeDir, 'raw')
  const sourceDir = join(outputDir, 'qa-browser-test', 'BCIN-2681')
  mkdirSync(sourceDir, { recursive: true })
  for (const [name, content] of Object.entries(rawFiles)) writeFileSync(join(sourceDir, name), content)
  mkdirSync(join(knowledgeDir, 'operational'), { recursive: true })
  writeFileSync(join(knowledgeDir, '_catalog.json'), JSON.stringify({ entries: catalogEntries }))
  return { root, outputDir, knowledgeDir, rawDir, rawRunDir: join(rawDir, 'qa-browser-test', 'BCIN-2681') }
}

const articleEntry = (over = {}) => ({
  slug: 'lessons-BCIN-2681',
  body_path: 'operational/lessons-BCIN-2681.md',
  source: 'qa-browser-test/BCIN-2681',
  updated_at: '2026-07-21T00:00:00.000Z',
  ...over,
})

describe('injectKnowledge', () => {
  it('returns no-files-collected when collect yields zero files', async () => {
    const collectFn = async () => ({ collected: [], warnings: ['missing dir'] })

    const result = await injectKnowledge('qa-plan-orchestrator', 'BCED-9999', undefined, {
      collectFn,
      outputDir: '/tmp/fake-out',
      knowledgeDir: '/tmp/fake-knowledge',
      rawDir: '/tmp/fake-raw',
    })

    expect(result.compiled).toBe(false)
    expect(result.reason).toBe('no-files-collected')
    expect(result.warnings).toEqual(['missing dir'])
  })

  it('catches thrown errors from collect and returns compiled:false', async () => {
    const collectFn = async () => { throw new Error('disk went away') }

    const result = await injectKnowledge('qa-plan-orchestrator', 'BCED-4570', undefined, { collectFn })

    expect(result.compiled).toBe(false)
    expect(result.error).toBe('disk went away')
  })

  it('passes the derived paths through to collect', async () => {
    const seen = {}
    const collectFn = async (outputDir, source, runKey, rawDir) => {
      Object.assign(seen, { outputDir, source, runKey, rawDir })
      return { collected: [], warnings: [] }
    }

    await injectKnowledge('qa-plan-orchestrator', 'BCED-4570', '/some/runDir', {
      collectFn, outputDir: '/tmp/out', rawDir: '/tmp/raw',
    })

    expect(seen).toEqual({
      outputDir: '/tmp/out', source: 'qa-plan-orchestrator', runKey: 'BCED-4570', rawDir: '/tmp/raw',
    })
  })
})

describe('injectKnowledge — dispatch', () => {
  it('emits a manifest with no environment selector involved', async () => {
    const s = scaffold('inject-emit-')
    try {
      const result = await injectKnowledge('qa-browser-test', 'BCIN-2681', undefined, {
        outputDir: s.outputDir, knowledgeDir: s.knowledgeDir, rawDir: s.rawDir,
      })
      expect(result.pending).toBe(true)
      expect(result.manifestPath).toMatch(/spawn_manifest_compile\.json$/)
      expect(result.llmOutputFile).toMatch(/llm_compile_output\.md$/)
      expect(result.reason).toMatch(/^no_article:/)

      expect(existsSync(result.manifestPath)).toBe(true)
      const manifest = JSON.parse(readFileSync(result.manifestPath, 'utf8'))
      expect(manifest.requests[0].dispatch.agentName).toBe('qa-wiki-compiler')
      expect(manifest.requests[0].dispatch.args.output_file).toBe(result.llmOutputFile)
      expect(manifest.requests[0].dispatch.args.task).toContain('lessons')
    } finally {
      rmSync(s.root, { recursive: true, force: true })
    }
  })

  it('returns a friendly error when opts.llmOutputFile points to a missing file', async () => {
    const s = scaffold('inject-resume-missing-')
    try {
      const result = await injectKnowledge('qa-browser-test', 'BCIN-2681', undefined, {
        outputDir: s.outputDir, knowledgeDir: s.knowledgeDir, rawDir: s.rawDir,
        llmOutputFile: join(s.root, 'does-not-exist.md'),
      })
      expect(result.compiled).toBe(false)
      expect(result.error).toMatch(/LLM output file not found/)
      expect(result.retryCommand).toMatch(/strategy-knowledge\/scripts\/run\.sh compile/)
    } finally {
      rmSync(s.root, { recursive: true, force: true })
    }
  })

  it('stamps the raw digest on a successful resume compile', async () => {
    const s = scaffold('inject-resume-ok-')
    const llmOutputFile = join(s.root, 'llm.md')
    writeFileSync(llmOutputFile, [
      '---',
      'title: Lessons',
      'type: operational',
      'tags: [library]',
      'status: draft',
      'source: qa-browser-test/BCIN-2681',
      '---',
      '',
      '## Key facts',
      '',
      '- the grid keeps its sort across a reopen',
    ].join('\n'))
    try {
      const result = await injectKnowledge('qa-browser-test', 'BCIN-2681', undefined, {
        outputDir: s.outputDir, knowledgeDir: s.knowledgeDir, rawDir: s.rawDir, llmOutputFile,
      })
      expect(result.error).toBeUndefined()
      expect(result.compiled).toBe(true)

      const stamp = JSON.parse(readFileSync(join(s.rawRunDir, COMPILE_STAMP_BASENAME), 'utf8'))
      expect(stamp.source).toBe('qa-browser-test')
      expect(stamp.run_key).toBe('BCIN-2681')
      expect(stamp.raw_digest).toBe(digestRawContent([{ name: 'lessons.md', content: '# lessons\nfact' }]))
      expect(stamp.article_slug).toBe(result.articlePath.split('/').pop().replace(/\.md$/, ''))
    } finally {
      rmSync(s.root, { recursive: true, force: true })
    }
  })
})

describe('injectKnowledge — skip gate', () => {
  // Runs the emit path once to populate knowledge/raw, then plants a stamp that
  // matches what is now on disk. That is the state a finalize re-entry sees.
  async function primeStamp(s, slug) {
    await injectKnowledge('qa-browser-test', 'BCIN-2681', undefined, {
      outputDir: s.outputDir, knowledgeDir: s.knowledgeDir, rawDir: s.rawDir,
    })
    writeFileSync(join(s.rawRunDir, COMPILE_STAMP_BASENAME), JSON.stringify({
      source: 'qa-browser-test',
      run_key: 'BCIN-2681',
      article_slug: slug,
      raw_digest: digestRawContent([{ name: 'lessons.md', content: '# lessons\nfact' }]),
      compiled_at: '2026-07-21T00:00:00.000Z',
    }))
  }

  it('skips, with a reason naming the article, when nothing changed', async () => {
    const s = scaffold('inject-skip-', { catalogEntries: [articleEntry()] })
    try {
      await primeStamp(s, 'lessons-BCIN-2681')
      const result = await injectKnowledge('qa-browser-test', 'BCIN-2681', undefined, {
        outputDir: s.outputDir, knowledgeDir: s.knowledgeDir, rawDir: s.rawDir,
      })
      expect(result.skipped).toBe(true)
      expect(result.pending).toBeUndefined()
      expect(result.compiled).toBe(false)
      expect(result.reason).toMatch(/^article_already_current:/)
      expect(result.reason).toContain('lessons-BCIN-2681')
      expect(result.articleSlug).toBe('lessons-BCIN-2681')
    } finally {
      rmSync(s.root, { recursive: true, force: true })
    }
  })

  it('compiles again once a collected raw file changes', async () => {
    const s = scaffold('inject-skip-changed-', { catalogEntries: [articleEntry()] })
    try {
      await primeStamp(s, 'lessons-BCIN-2681')
      // A new lesson lands in the source run and is collected on the next pass.
      writeFileSync(join(s.outputDir, 'qa-browser-test', 'BCIN-2681', 'lessons.md'), '# lessons\nfact\nnew fact')
      const result = await injectKnowledge('qa-browser-test', 'BCIN-2681', undefined, {
        outputDir: s.outputDir, knowledgeDir: s.knowledgeDir, rawDir: s.rawDir,
      })
      expect(result.pending).toBe(true)
      expect(result.reason).toMatch(/^raw_changed:/)
    } finally {
      rmSync(s.root, { recursive: true, force: true })
    }
  })

  it('compiles under force even when it would otherwise skip', async () => {
    const s = scaffold('inject-skip-forced-', { catalogEntries: [articleEntry()] })
    try {
      await primeStamp(s, 'lessons-BCIN-2681')
      const result = await injectKnowledge('qa-browser-test', 'BCIN-2681', undefined, {
        outputDir: s.outputDir, knowledgeDir: s.knowledgeDir, rawDir: s.rawDir, force: true,
      })
      expect(result.pending).toBe(true)
      expect(result.reason).toMatch(/^forced:/)
    } finally {
      rmSync(s.root, { recursive: true, force: true })
    }
  })

  it('compiles when an article exists but no stamp says what produced it', async () => {
    const s = scaffold('inject-skip-nostamp-', { catalogEntries: [articleEntry()] })
    try {
      const result = await injectKnowledge('qa-browser-test', 'BCIN-2681', undefined, {
        outputDir: s.outputDir, knowledgeDir: s.knowledgeDir, rawDir: s.rawDir,
      })
      expect(result.pending).toBe(true)
      expect(result.reason).toMatch(/^no_stamp:/)
    } finally {
      rmSync(s.root, { recursive: true, force: true })
    }
  })

  it('skips on a later run when staging rawDir is new but knowledgeDir still holds the stamp', async () => {
    const s = scaffold('inject-skip-durable-stamp-', {
      catalogEntries: [articleEntry({ type: 'operational' })],
    })
    const llmOutputFile = join(s.root, 'llm.md')
    writeFileSync(llmOutputFile, [
      '---',
      'title: Lessons',
      'type: operational',
      'tags: [library]',
      'status: draft',
      'source: qa-browser-test/BCIN-2681',
      '---',
      '',
      '## Key facts',
      '',
      '- the grid keeps its sort across a reopen',
    ].join('\n'))
    const staging1 = join(s.root, 'run-1', '.staging', 'wiki')
    const staging2 = join(s.root, 'run-2', '.staging', 'wiki')
    try {
      const compiled = await injectKnowledge('qa-browser-test', 'BCIN-2681', undefined, {
        outputDir: s.outputDir, knowledgeDir: s.knowledgeDir, rawDir: staging1, llmOutputFile,
      })
      expect(compiled.compiled).toBe(true)
      expect(compiled.error).toBeUndefined()

      const result = await injectKnowledge('qa-browser-test', 'BCIN-2681', undefined, {
        outputDir: s.outputDir, knowledgeDir: s.knowledgeDir, rawDir: staging2,
      })
      expect(result.skipped).toBe(true)
      expect(result.pending).toBeUndefined()
      expect(result.compiled).toBe(false)
      expect(result.reason).toMatch(/^article_already_current:/)
      expect(result.reason).not.toMatch(/^no_stamp:/)
    } finally {
      rmSync(s.root, { recursive: true, force: true })
    }
  })
})
