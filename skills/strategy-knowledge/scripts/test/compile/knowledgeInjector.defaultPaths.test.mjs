import { describe, it, expect } from 'vitest'
import { fileURLToPath } from 'node:url'
import { dirname, join } from 'node:path'
import { injectKnowledge } from '../../lib/compile/knowledgeInjector.mjs'
import { resolveMainRepoRoot } from '../../../../../lib/run-trace/paths.mjs'

// knowledgeDir/rawDir stay on this checkout (do not move knowledge/).
// outputDir is the primary checkout so ingest reads the same tree writers mint.
describe('injectKnowledge default path resolution', () => {
  it('resolves knowledge/raw to this checkout and output to the primary', async () => {
    // This test file lives at scripts/test/compile/, so the code root is five
    // directories up: compile → test → scripts → strategy-knowledge → skills → repo.
    const here = dirname(fileURLToPath(import.meta.url))
    const codeRoot = join(here, '..', '..', '..', '..', '..')
    const mainRoot = resolveMainRepoRoot({ env: process.env })

    let seenOutputDir
    let seenRawDir
    const collectFn = async (outputDir, _source, _runKey, rawDir) => {
      seenOutputDir = outputDir
      seenRawDir = rawDir
      return { collected: [], warnings: [] }
    }

    await injectKnowledge('qa-plan-orchestrator', 'BCED-0000', undefined, { collectFn })

    expect(seenOutputDir).toBe(join(mainRoot, 'output'))
    expect(seenRawDir).toBe(join(codeRoot, 'knowledge', 'raw'))
    expect(seenOutputDir).not.toBe(join(codeRoot, 'skills', 'output'))
  })
})
