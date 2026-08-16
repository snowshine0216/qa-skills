import { afterEach, describe, expect, it } from 'vitest'
import { mkdtemp, readFile, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { materializeQpoResearchProjection } from '../../lib/frozenEvidence/capture/qpoResearchProjection.mjs'

const roots = []
const sha = /^[0-9a-f]{64}$/
const projection = async args => materializeQpoResearchProjection({ featureId: 'BCVE-6124', ...args })
afterEach(async () => Promise.all(roots.splice(0).map(root => rm(root, { recursive: true, force: true }))))

describe('frozen research projection', () => {
  it('uses the production wiki formatter and top-level XF reservoir shape', async () => {
    const laneRoot = await mkdtemp(join(tmpdir(), 'qpo-research-projection-')); roots.push(laneRoot)
    const wiki = await projection({ family: 'wiki_knowledge', laneRoot, provider: { status: 'ok', articles: [{ slug: 'prior', title: 'Prior', type: 'operational', tags: [], body: 'known fact' }] } })
    expect(wiki[0]).toMatchObject({ target_path: 'context/wiki_knowledge_BCVE-6124.md', sha256: expect.stringMatching(sha) })
    await expect(readFile(join(laneRoot, wiki[0].source_path), 'utf8')).resolves.toContain('## Prior (prior)')
    const xf = await projection({ family: 'xf_knowledge', laneRoot, provider: { articles: [] } })
    expect(xf[0].target_path).toBe('context/xf_knowledge_BCVE-6124.json')
    await expect(readFile(join(laneRoot, xf[0].source_path), 'utf8')).resolves.toBe('{\n  "articles": []\n}\n')
  })

  it('requires selector-provided ordinary artifacts for capability and supplemental families', async () => {
    const laneRoot = await mkdtemp(join(tmpdir(), 'qpo-research-projection-')); roots.push(laneRoot)
    await expect(projection({ family: 'capability', laneRoot, provider: {} })).rejects.toThrow(/selector-provided/i)
    await expect(projection({ family: 'supplemental_research', laneRoot, provider: {} })).rejects.toThrow(/selector-provided/i)
    const rows = await projection({ family: 'capability', laneRoot, provider: { ordinary_artifacts: [{ target_path: 'context/capability_matrix_BCVE-6124.md', body_text: '# Capability matrix\n' }] } })
    expect(rows[0].target_path).toBe('context/capability_matrix_BCVE-6124.md')
  })
})
