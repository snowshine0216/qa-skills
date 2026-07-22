import { describe, it, expect } from 'vitest'
import { fileURLToPath } from 'node:url'
import { dirname, join } from 'node:path'
import { injectKnowledge } from '../../lib/compile/knowledgeInjector.mjs'

// Regression guard for the restructure depth-bump: knowledgeInjector.mjs moved
// from scripts/lib/ to scripts/lib/compile/, so its DEFAULT_REPO_ROOT ancestor
// climb had to gain one more '..'. defaultPaths()/DEFAULT_REPO_ROOT are module
// -private, so we exercise them the way production does: injectKnowledge with no
// explicit outputDir/knowledgeDir/rawDir passes the defaults to collectFn. This
// test fails RED with a 4x '..' climb (paths land under <repo>/skills) and GREEN
// with the correct 5x '..' climb (paths land at the repo root).
describe('injectKnowledge default path resolution', () => {
  it('resolves default output/knowledge/raw dirs to the REPO ROOT, not <repo>/skills', async () => {
    // This test file lives at scripts/test/compile/, so the repo root is five
    // directories up: compile → test → scripts → strategy-knowledge → skills → repo.
    const here = dirname(fileURLToPath(import.meta.url))
    const repoRoot = join(here, '..', '..', '..', '..', '..')

    let seenOutputDir
    let seenRawDir
    const collectFn = async (outputDir, _source, _runKey, rawDir) => {
      seenOutputDir = outputDir
      seenRawDir = rawDir
      return { collected: [], warnings: [] }
    }

    await injectKnowledge('qa-plan-orchestrator', 'BCED-0000', undefined, { collectFn })

    expect(seenOutputDir).toBe(join(repoRoot, 'output'))
    expect(seenRawDir).toBe(join(repoRoot, 'knowledge', 'raw'))
    // Guards the exact regression: a stale climb points these under <repo>/skills.
    expect(seenOutputDir).not.toContain(`${join('skills', 'output')}`)
  })
})
