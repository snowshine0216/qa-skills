import { createHash } from 'node:crypto'
import * as fs from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
import { createInputVerifier } from '../../lib/campaign/productionRuntime.mjs'
import { portableCorpusRoot } from '../../lib/campaign/portableFrozenCorpus.mjs'

const roots = []
const sha = bytes => createHash('sha256').update(bytes).digest('hex')
const families = Object.freeze(['jira', 'github', 'confluence', 'figma', 'wiki_knowledge', 'capability', 'knowledge_pack', 'deep_research', 'supplemental_research', 'xf_knowledge'])

afterEach(() => Promise.all(roots.splice(0).map(root => fs.rm(root, { recursive: true, force: true }))))

describe('production input verifier', () => {
  it('validates a complete schema-v2 aggregate lock without decomposing it into legacy lane locks', async () => {
    const repositoryRoot = await fs.mkdtemp(join(tmpdir(), 'production-input-verifier-'))
    roots.push(repositoryRoot)
    const campaign = 'golden-backtest-v1'
    const frozenRoot = portableCorpusRoot(campaign)
    const relativePath = 'BCVE-6124/unified/native/evidence.json'
    const coordinate = `${frozenRoot}/${relativePath}`
    const bytes = Buffer.from('{"evidence":true}\n')
    const absolutePath = join(repositoryRoot, coordinate)
    await fs.mkdir(join(absolutePath, '..'), { recursive: true })
    await fs.writeFile(absolutePath, bytes)
    const digest = sha(bytes)
    const lane = {
      case_id: 'BCVE-6124', lane: 'unified', design_evidence: 'required', labels: ['unified'],
      families: Object.fromEntries(families.map(name => [name, { status: 'frozen', files: [{ path: coordinate, sha256: digest, byte_size: bytes.length }] }])),
      github: { search_ledger: [{ key: 'BCVE-6124', status: 'complete', candidateIds: [] }], included_ledger: [], excluded_ledger: [] },
      figma: { digests: [digest] },
    }
    const lock = {
      schema_version: 2, kind: 'qpo-portable-frozen-input-lock', campaign_id: campaign, frozen_root: frozenRoot,
      cases: { 'BCVE-6124': { lanes: { unified: lane } } },
      files: [{ path: coordinate, sha256: digest, byte_size: bytes.length }],
      corpus_tree_digest: sha(Buffer.concat([Buffer.from(relativePath), Buffer.from('\0'), bytes, Buffer.from('\0')])),
    }

    await expect(createInputVerifier(join(repositoryRoot, 'output'), campaign, { repositoryRoot })(lock)).resolves.toMatchObject({ ok: true, rows: [{ ok: true }] })
  })
})
