import { afterEach, describe, expect, it, vi } from 'vitest'
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { createGlossaryStore } from '../lib/glossaryStore.mjs'

const roots = []
const fixture = () => {
  const root = mkdtempSync(join(tmpdir(), 'glossary-store-')), seedPath = join(root, 'seed.json')
  roots.push(root)
  writeFileSync(seedPath, `${JSON.stringify({ schema_version: 1, entries: [
    { entry_id: 'company:da', abbreviation: 'DA', expansion: 'Derived Attribute', version: 1, status: 'active' },
  ] })}\n`)
  return { root: join(root, 'state'), seedPath }
}
afterEach(() => roots.splice(0).forEach(root => rmSync(root, { recursive: true, force: true })))

describe('governed glossary store', () => {
  it('previews and inserts a versioned entry with impacted candidates and a journal event', async () => {
    const journal = { append: vi.fn(async event => event) }
    const store = await createGlossaryStore({ ...fixture(), journal, candidateMatches: { ICS: ['golden:BCIN-1'] } })
    const input = { action: 'insert', abbreviation: 'ICS', expansion: 'In canvas selector', reviewer: 'qa-owner', reason: 'Company term', expected_digest: (await store.read()).digest }
    const preview = await store.preview(input)
    expect(preview).toMatchObject({ impacted_candidates: ['golden:BCIN-1'], application_state: 'pending-apply' })
    const saved = await store.mutate(input)
    expect(saved.entries.find(entry => entry.abbreviation === 'ICS')).toMatchObject({ version: 1, status: 'active' })
    expect(journal.append).toHaveBeenCalledWith(expect.objectContaining({ type: 'glossary.inserted', actor: 'qa-owner' }))
    expect(await store.staleCandidates()).toEqual(['golden:BCIN-1'])
    await store.mutate({ action: 'insert', abbreviation: 'RWD', expansion: 'Responsive Web Design', reviewer: 'qa-owner', reason: 'Term', expected_digest: saved.digest })
    expect(await store.staleCandidates()).toEqual(['golden:BCIN-1'])
  })

  it('updates and archives without deleting history', async () => {
    const store = await createGlossaryStore({ ...fixture() })
    const first = await store.read()
    const updated = await store.mutate({ action: 'update', abbreviation: 'da', expansion: 'Derived attribute', reviewer: 'r', reason: 'Case convention', expected_digest: first.digest })
    expect(updated.entries[0]).toMatchObject({ entry_id: 'company:da', version: 2, status: 'active' })
    const archived = await store.mutate({ action: 'archive', abbreviation: 'DA', reviewer: 'r', reason: 'Retired', expected_digest: updated.digest })
    expect(archived.entries[0]).toMatchObject({ entry_id: 'company:da', version: 3, status: 'archived' })
  })

  it('rejects duplicate, stale, unaudited, invalid, and delete mutations', async () => {
    const store = await createGlossaryStore({ ...fixture() }), current = await store.read()
    const base = { reviewer: 'r', reason: 'reason', expected_digest: current.digest }
    await expect(store.mutate({ ...base, action: 'insert', abbreviation: 'da', expansion: 'Duplicate' })).rejects.toThrow(/duplicate/i)
    await expect(store.mutate({ ...base, action: 'update', abbreviation: 'DA', expansion: 'Changed', expected_digest: `sha256:${'0'.repeat(64)}` })).rejects.toThrow(/stale/i)
    await expect(store.mutate({ ...base, action: 'delete', abbreviation: 'DA' })).rejects.toThrow(/insert, update, or archive/i)
    await expect(store.mutate({ ...base, action: 'insert', abbreviation: 'D A', expansion: 'Invalid' })).rejects.toThrow(/invalid/i)
    await expect(store.mutate({ ...base, action: 'archive', abbreviation: 'DA', reviewer: '' })).rejects.toThrow(/reviewer/i)
  })
})
