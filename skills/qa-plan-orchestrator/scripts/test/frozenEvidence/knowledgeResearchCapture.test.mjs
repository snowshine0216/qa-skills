import { describe, expect, it } from 'vitest'
import { mkdtemp, mkdir, rm, symlink, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { createHash } from 'node:crypto'
import { bindReviewedResearchBodies, renderKnowledgeResearchCapture, validateAuthoritativeResearchBodies, validateQpoResearchAuthority } from '../../lib/frozenEvidence/capture/knowledgeResearchCapture.mjs'

const sha = bytes => createHash('sha256').update(bytes).digest('hex')
const mapsQuery = 'Google Maps JavaScript API documentation site:developers.google.com/maps'
const authority = Object.freeze({ provider: 'tavily', query_inventory: [{ query: mapsQuery, result_policy: 'nonzero' }], source_selection: [{ source_id: 'maps-js', url_prefix: 'https://developers.google.com/maps/', required: true }] })
const payload = ({ body } = {}) => ({
  source_provenance: { provider: 'tavily', query: mapsQuery }, terminal_status: 'complete',
  query_ledger: [{ query: mapsQuery, status: 'complete', results: [{ source_id: 'maps-js', url: 'https://developers.google.com/maps/documentation/javascript' }] }],
  selection_ledger: [{ source_id: 'maps-js', status: 'reviewed', provenance: { provider: 'tavily', query: mapsQuery, url: 'https://developers.google.com/maps/documentation/javascript' }, ...body }],
})

describe('authoritative frozen research capture', () => {
  it('rejects an arbitrary or omitted query inventory when the source contract authorizes one exact query', () => {
    expect(() => renderKnowledgeResearchCapture(payload(), { authority })).not.toThrow()
    expect(() => renderKnowledgeResearchCapture({ ...payload(), query_ledger: [] }, { authority })).toThrow(/query inventory/i)
    expect(() => renderKnowledgeResearchCapture({ ...payload(), query_ledger: [{ query: 'different query', status: 'zero_results', results: [] }] }, { authority })).toThrow(/query inventory/i)
  })

  it('requires an actual, in-root reviewed source body whose digest and size recompute', async () => {
    const root = await mkdtemp(join(tmpdir(), 'frozen-research-'))
    try {
      const bytes = Buffer.from('reviewed Google Maps body')
      const bound = await bindReviewedResearchBodies({ payload: payload({ body: { body_text: bytes.toString('utf8') } }), outputRoot: root })
      const provider = renderKnowledgeResearchCapture(bound, { authority })
      await expect(validateAuthoritativeResearchBodies({ provider, authority, sourceRoot: root })).resolves.toMatchObject([{ source_id: 'maps-js' }])
      const digestDrift = { ...provider, selection_ledger: [{ ...provider.selection_ledger[0], body_sha256: 'a'.repeat(64) }] }
      await expect(validateAuthoritativeResearchBodies({ provider: digestDrift, authority, sourceRoot: root })).rejects.toThrow(/digest/i)
      await expect(validateAuthoritativeResearchBodies({ provider: renderKnowledgeResearchCapture(payload({ body: { body_path: '../outside.txt', body_sha256: sha(bytes), body_byte_size: bytes.length } }), { authority }), authority, sourceRoot: root })).rejects.toThrow(/outside/i)
    } finally { await rm(root, { recursive: true, force: true }) }
  })

  it('rejects a symlinked research-body directory before writing reviewed bytes', async () => {
    const root = await mkdtemp(join(tmpdir(), 'frozen-research-link-'))
    const outside = await mkdtemp(join(tmpdir(), 'frozen-research-outside-'))
    try {
      await symlink(outside, join(root, 'research-bodies'))
      await expect(bindReviewedResearchBodies({ payload: payload({ body: { body_text: 'must stay inside' } }), outputRoot: root })).rejects.toThrow(/symbolic link|regular directories|escapes/i)
    } finally {
      await Promise.all([rm(root, { recursive: true, force: true }), rm(outside, { recursive: true, force: true })])
    }
  })

  it('permits zero or N/A only when the authoritative contract explicitly authorizes it', () => {
    const zero = { source_provenance: { provider: 'tavily', query: 'optional' }, terminal_status: 'zero_results', query_ledger: [{ query: 'optional', status: 'zero_results', results: [] }], selection_ledger: [] }
    expect(() => renderKnowledgeResearchCapture(zero, { authority: { provider: 'tavily', query_inventory: [{ query: 'optional', result_policy: 'zero_allowed' }], source_selection: [] } })).not.toThrow()
    expect(() => renderKnowledgeResearchCapture(zero, { authority: { provider: 'tavily', query_inventory: [{ query: 'optional', result_policy: 'nonzero' }], source_selection: [] } })).toThrow(/non-zero/i)
  })

  it('accepts generic authority only when it is the digest-bound output of a pinned QPO selector', () => {
    const qpoCommit = 'a'.repeat(40)
    const output = { selection: 'QPO production selector result' }
    const selected = { ...authority, selector_provenance: { owner: 'qpo', qpo_commit: qpoCommit, output, output_sha256: sha(Buffer.from(`${JSON.stringify(output, null, 2)}\n`)) } }
    const trustedSelector = { parent_attested: true, qpo_commit: qpoCommit, output_sha256: selected.selector_provenance.output_sha256 }
    expect(() => validateQpoResearchAuthority({ authority: selected, qpoCommit, trustedSelector })).not.toThrow()
    expect(() => validateQpoResearchAuthority({ authority: selected, qpoCommit, trustedSelector: { ...trustedSelector, output_sha256: 'b'.repeat(64) } })).toThrow(/parent-attested/i)
  })
})
