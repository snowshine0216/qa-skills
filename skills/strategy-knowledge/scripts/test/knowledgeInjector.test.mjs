import { describe, it, expect } from 'vitest'
import { mkdtempSync, mkdirSync, writeFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { injectKnowledge } from '../lib/knowledgeInjector.mjs'

describe('injectKnowledge', () => {
  it('returns no-files-collected when collect yields zero files', async () => {
    const collectFn = async () => ({ collected: [], warnings: ['missing dir'] })
    const compileFn = async () => { throw new Error('compile should not run') }

    const result = await injectKnowledge('qa-plan-orchestrator', 'BCED-9999', undefined, {
      collectFn,
      compileFn,
      outputDir: '/tmp/fake-out',
      knowledgeDir: '/tmp/fake-knowledge',
      rawDir: '/tmp/fake-raw',
    })

    expect(result.compiled).toBe(false)
    expect(result.reason).toBe('no-files-collected')
    expect(result.warnings).toEqual(['missing dir'])
  })

  it('returns compiled:true with articlePath on successful compile', async () => {
    const collectFn = async () => ({ collected: ['/tmp/raw/a.md'], warnings: [] })
    const compileFn = async () => ({ articlePath: '/tmp/knowledge/articles/a.md', warnings: ['hint'] })

    const result = await injectKnowledge('qa-plan-orchestrator', 'BCED-4570', undefined, {
      collectFn,
      compileFn,
      outputDir: '/tmp/out',
      knowledgeDir: '/tmp/knowledge',
      rawDir: '/tmp/raw',
    })

    expect(result.compiled).toBe(true)
    expect(result.articlePath).toBe('/tmp/knowledge/articles/a.md')
    expect(result.warnings).toContain('hint')
  })

  it('propagates compile error without throwing', async () => {
    const collectFn = async () => ({ collected: ['/tmp/raw/a.md'], warnings: [] })
    const compileFn = async () => ({ error: 'bridge failed', retryCommand: 'bash run.sh compile ...', warnings: [] })

    const result = await injectKnowledge('qa-plan-orchestrator', 'BCED-4570', undefined, {
      collectFn,
      compileFn,
    })

    expect(result.compiled).toBe(false)
    expect(result.error).toBe('bridge failed')
    expect(result.retryCommand).toBe('bash run.sh compile ...')
  })

  it('catches thrown errors from collect and returns compiled:false', async () => {
    const collectFn = async () => { throw new Error('disk went away') }
    const compileFn = async () => ({ articlePath: '/tmp/unused', warnings: [] })

    const result = await injectKnowledge('qa-plan-orchestrator', 'BCED-4570', undefined, {
      collectFn,
      compileFn,
    })

    expect(result.compiled).toBe(false)
    expect(result.error).toBe('disk went away')
  })

  it('accepts runDir as third arg but does not use it', async () => {
    const collectFn = async (outputDir, source, runKey, rawDir) => {
      expect(outputDir).toBe('/tmp/out')
      expect(source).toBe('qa-plan-orchestrator')
      expect(runKey).toBe('BCED-4570')
      expect(rawDir).toBe('/tmp/raw')
      return { collected: [], warnings: [] }
    }

    const result = await injectKnowledge('qa-plan-orchestrator', 'BCED-4570', '/some/runDir/that/should/be/ignored', {
      collectFn,
      outputDir: '/tmp/out',
      rawDir: '/tmp/raw',
    })

    expect(result.compiled).toBe(false)
  })
})

describe('injectKnowledge — orchestrator emit mode', () => {
  it('returns { pending: true, manifestPath, llmOutputFile } when SPAWN_BRIDGE=orchestrator and no llmOutput supplied', async () => {
    const root = mkdtempSync(join(tmpdir(), 'inject-orchestrator-'))
    const outputDir = join(root, 'output')
    const knowledgeDir = join(root, 'kb')
    const rawDir = join(knowledgeDir, 'raw')
    mkdirSync(join(outputDir, 'qa-browser-test', 'BCIN-2681'), { recursive: true })
    writeFileSync(join(outputDir, 'qa-browser-test', 'BCIN-2681', 'lessons.md'), '# lessons\nfact')
    mkdirSync(join(knowledgeDir, 'operational'), { recursive: true })
    writeFileSync(join(knowledgeDir, '_catalog.json'), JSON.stringify({ entries: [] }))

    const prevBridge = process.env.SPAWN_BRIDGE
    process.env.SPAWN_BRIDGE = 'orchestrator'
    try {
      const result = await injectKnowledge('qa-browser-test', 'BCIN-2681', undefined, {
        outputDir, knowledgeDir, rawDir,
      })
      expect(result.pending).toBe(true)
      expect(result.manifestPath).toMatch(/spawn_manifest_compile\.json$/)
      expect(result.llmOutputFile).toMatch(/llm_compile_output\.md$/)
    } finally {
      process.env.SPAWN_BRIDGE = prevBridge
      rmSync(root, { recursive: true, force: true })
    }
  })
})
