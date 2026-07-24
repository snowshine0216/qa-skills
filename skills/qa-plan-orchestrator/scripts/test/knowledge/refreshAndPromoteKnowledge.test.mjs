// Fix 1: Phase 0 reindexes the knowledge catalog and promotes domain/operational
// drafts before wiki retrieval. Promotion runs only under SPAWN_BRIDGE=orchestrator.
import { describe, it, expect, beforeEach, afterEach } from 'vitest'
import { mkdirSync, mkdtempSync, readFileSync, writeFileSync, rmSync, existsSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { refreshAndPromoteKnowledge } from '../../lib/phase0/knowledgeRefresh.mjs'
import { OrchestratorSpawnSignal } from '../../lib/spawnAgents.mjs'

let knowledgeDir
let runDir
const saved = {}

function writeArticle(type, slug, status, tags) {
  mkdirSync(join(knowledgeDir, type), { recursive: true })
  writeFileSync(join(knowledgeDir, type, `${slug}.md`),
    `---\ntitle: ${slug}\ntype: ${type}\ntags: [${tags.join(', ')}]\nsource: qa/${slug}\ncreated_at: 2026-04-18T00:00:00Z\nupdated_at: 2026-04-18T00:00:00Z\nstatus: ${status}\n---\n\n${slug} body.\n`)
}

beforeEach(() => {
  knowledgeDir = mkdtempSync(join(tmpdir(), 'p0-knowledge-'))
  runDir = mkdtempSync(join(tmpdir(), 'p0-run-'))
  saved.KNOWLEDGE_DIR = process.env.KNOWLEDGE_DIR
  saved.SPAWN_BRIDGE = process.env.SPAWN_BRIDGE
  saved.PROMOTE = process.env.STRATEGY_KNOWLEDGE_AUTO_PROMOTE
  process.env.KNOWLEDGE_DIR = knowledgeDir
})

afterEach(() => {
  for (const [k, v] of [['KNOWLEDGE_DIR', saved.KNOWLEDGE_DIR], ['SPAWN_BRIDGE', saved.SPAWN_BRIDGE], ['STRATEGY_KNOWLEDGE_AUTO_PROMOTE', saved.PROMOTE]]) {
    if (v === undefined) delete process.env[k]; else process.env[k] = v
  }
  rmSync(knowledgeDir, { recursive: true, force: true })
  rmSync(runDir, { recursive: true, force: true })
})

describe('refreshAndPromoteKnowledge', () => {
  it('reindexes the catalog even when promotion is disabled', async () => {
    process.env.SPAWN_BRIDGE = 'orchestrator'
    process.env.STRATEGY_KNOWLEDGE_AUTO_PROMOTE = 'false'
    writeArticle('operational', 'novel', 'draft', ['x'])
    await refreshAndPromoteKnowledge('FEAT-1', runDir)
    expect(existsSync(join(knowledgeDir, '_catalog.json'))).toBe(true)
    // promotion disabled → draft untouched
    expect(readFileSync(join(knowledgeDir, 'operational', 'novel.md'), 'utf8')).toContain('status: draft')
  })

  it('does NOT promote under a non-orchestrator bridge (drafts untouched)', async () => {
    process.env.SPAWN_BRIDGE = 'stub'
    writeArticle('operational', 'novel', 'draft', ['x'])
    await refreshAndPromoteKnowledge('FEAT-1', runDir)
    expect(readFileSync(join(knowledgeDir, 'operational', 'novel.md'), 'utf8')).toContain('status: draft')
  })

  it('flips a novel draft to reviewed under the orchestrator bridge (no mergeable → no spawn)', async () => {
    process.env.SPAWN_BRIDGE = 'orchestrator'
    writeArticle('operational', 'novel', 'draft', ['unique-topic'])
    await refreshAndPromoteKnowledge('FEAT-1', runDir)
    expect(readFileSync(join(knowledgeDir, 'operational', 'novel.md'), 'utf8')).toContain('status: reviewed')
  })

  it('throws OrchestratorSpawnSignal for a mergeable draft (flips novel first)', async () => {
    process.env.SPAWN_BRIDGE = 'orchestrator'
    writeArticle('operational', 'base', 'reviewed', ['grid'])
    writeArticle('operational', 'mergeable', 'draft', ['grid', 'sort'])
    writeArticle('operational', 'novel', 'draft', ['unique-topic'])
    await expect(refreshAndPromoteKnowledge('FEAT-1', runDir)).rejects.toBeInstanceOf(OrchestratorSpawnSignal)
    // novel flipped before the spawn fired
    expect(readFileSync(join(knowledgeDir, 'operational', 'novel.md'), 'utf8')).toContain('status: reviewed')
    // a promote manifest was emitted for the mergeable draft
    expect(existsSync(join(knowledgeDir, 'raw', '_promote', 'mergeable'))).toBe(true)
  })

  it('never promotes cross_functional drafts (XF reservoir stays draft)', async () => {
    process.env.SPAWN_BRIDGE = 'orchestrator'
    writeArticle('cross_functional', 'xf_pattern', 'draft', ['grid'])
    await refreshAndPromoteKnowledge('FEAT-1', runDir)
    expect(readFileSync(join(knowledgeDir, 'cross_functional', 'xf_pattern.md'), 'utf8')).toContain('status: draft')
  })
})
