// Surfaced while making S10 finding #3 hermetically testable, and a real
// latent bug in its own right: `KNOWLEDGE_DIR` is honoured by the READ path
// (lib/wiki-retrieval.mjs:157) and was silently ignored by the WRITE path.
//
// An operator who points KNOWLEDGE_DIR at another knowledge base therefore
// retrieved from that base and wrote compiled articles back into the repo's —
// two different bases in one run, with nothing saying so. SKILL.md documents
// the variable as the way to point the skill at a different knowledge base, so
// the write path honouring it is the documented behaviour, not a new knob.
//
// outputDir deliberately stays repo-rooted: it names where SOURCE SKILLS wrote
// their run output, which is not what KNOWLEDGE_DIR is about.
import { describe, it, expect, afterEach, vi } from 'vitest'
import { fileURLToPath } from 'node:url'
import { dirname, join } from 'node:path'
import { injectKnowledge } from '../../lib/compile/knowledgeInjector.mjs'
import { resolveMainRepoRoot } from '../../../../../lib/run-trace/paths.mjs'

const here = dirname(fileURLToPath(import.meta.url))
const repoRoot = join(here, '..', '..', '..', '..', '..')

async function seenPathsFor() {
  const seen = {}
  const collectFn = async (outputDir, _source, _runKey, rawDir) => {
    seen.outputDir = outputDir
    seen.rawDir = rawDir
    return { collected: [], warnings: [] }
  }
  await injectKnowledge('qa-plan-orchestrator', 'BCED-0000', undefined, { collectFn })
  return seen
}

describe('injectKnowledge — KNOWLEDGE_DIR', () => {
  afterEach(() => { vi.unstubAllEnvs() })

  it('writes raw collection under KNOWLEDGE_DIR when it is set', async () => {
    vi.stubEnv('KNOWLEDGE_DIR', '/tmp/elsewhere-knowledge')
    const seen = await seenPathsFor()
    expect(seen.rawDir).toBe(join('/tmp/elsewhere-knowledge', 'raw'))
  })

  it('leaves outputDir on the primary checkout — KNOWLEDGE_DIR does not move source output', async () => {
    vi.stubEnv('KNOWLEDGE_DIR', '/tmp/elsewhere-knowledge')
    const seen = await seenPathsFor()
    expect(seen.outputDir).toBe(join(resolveMainRepoRoot({ env: process.env }), 'output'))
  })

  it('falls back to the repo knowledge dir when KNOWLEDGE_DIR is unset', async () => {
    const seen = await seenPathsFor()
    expect(seen.rawDir).toBe(join(repoRoot, 'knowledge', 'raw'))
  })

  it('lets an explicit opts.rawDir still win over the env var', async () => {
    vi.stubEnv('KNOWLEDGE_DIR', '/tmp/elsewhere-knowledge')
    let seenRawDir
    const collectFn = async (_o, _s, _k, rawDir) => { seenRawDir = rawDir; return { collected: [], warnings: [] } }
    await injectKnowledge('qa-plan-orchestrator', 'BCED-0000', undefined, { collectFn, rawDir: '/tmp/explicit-raw' })
    expect(seenRawDir).toBe('/tmp/explicit-raw')
  })
})
