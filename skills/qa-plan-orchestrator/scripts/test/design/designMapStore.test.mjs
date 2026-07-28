import { describe, expect, it, beforeEach, afterEach } from 'vitest'
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import {
  DESIGN_INGESTION,
  DESIGN_SHARD_SCHEMA_VERSION,
  persistDesignDecision,
  readAllDesignShards,
  readDesignShard,
  resolveDesignMapDir,
  shardPathFor,
} from '../../lib/design/designMapStore.mjs'

let dir
beforeEach(() => { dir = mkdtempSync(join(tmpdir(), 'design-map-')) })
afterEach(() => rmSync(dir, { recursive: true, force: true }))

const writeRaw = (key, body) => writeFileSync(join(dir, `${key}.json`), body)

describe('resolveDesignMapDir', () => {
  it('honours the injectable override so a test never touches the committed shards', () => {
    expect(resolveDesignMapDir({ FQPO_DESIGN_MAP_DIR: '/tmp/elsewhere' })).toBe('/tmp/elsewhere')
  })

  it('defaults to references/design-map under the skill root', () => {
    expect(resolveDesignMapDir({})).toMatch(/references\/design-map$/)
  })
})

describe('shardPathFor', () => {
  it('builds <dir>/<KEY>.json for a safe key', () => {
    expect(shardPathFor('/m', 'BCIN-8194')).toBe('/m/BCIN-8194.json')
  })

  it.each([['../escape'], ['a/b'], [''], ['has space'], [null], [42]])(
    'refuses %p as a feature key — a key becomes a filename', (key) => {
      expect(() => shardPathFor('/m', key)).toThrow(/DESIGN_MAP_INVALID_FEATURE_KEY/)
    })
})

describe('readDesignShard', () => {
  it('returns null for an unmapped feature — the expected common case', async () => {
    await expect(readDesignShard(dir, 'BCIN-1')).resolves.toBeNull()
  })

  it('round-trips a persisted decision', async () => {
    await persistDesignDecision(dir, 'BCIN-1', {
      seed_confluence_url: 'https://x.atlassian.net/wiki/spaces/T/pages/1/Design',
      design_ingestion: DESIGN_INGESTION.INGEST,
      decided_by: 'operator@example.com',
      decided_at: '2026-07-28T00:00:00.000Z',
    })
    const entry = await readDesignShard(dir, 'BCIN-1')
    expect(entry.design_ingestion).toBe('ingest')
    expect(entry.seed_confluence_url).toContain('/pages/1/')
    expect(entry.decided_by).toBe('operator@example.com')
  })

  it('writes the schema version and the feature key into the document', async () => {
    await persistDesignDecision(dir, 'BCIN-1', {
      design_ingestion: DESIGN_INGESTION.SKIPPED, decided_by: 'op', decided_at: '2026-07-28T00:00:00.000Z',
    })
    const doc = JSON.parse(readFileSync(join(dir, 'BCIN-1.json'), 'utf8'))
    expect(doc.schema_version).toBe(DESIGN_SHARD_SCHEMA_VERSION)
    expect(doc.feature_key).toBe('BCIN-1')
  })

  // Fail-closed is the point: a corrupt answer must never read as "never asked",
  // which would silently re-ask, or worse, silently proceed without a design.
  it('throws rather than treating malformed JSON as unmapped', async () => {
    writeRaw('BCIN-1', '{not json')
    await expect(readDesignShard(dir, 'BCIN-1')).rejects.toThrow(/DESIGN_MAP_SHARD_MALFORMED/)
  })

  it('throws on a wrong schema version', async () => {
    writeRaw('BCIN-1', JSON.stringify({ schema_version: 99, feature_key: 'BCIN-1', entry: {} }))
    await expect(readDesignShard(dir, 'BCIN-1')).rejects.toThrow(/DESIGN_MAP_SHARD_SCHEMA_VERSION/)
  })

  it('throws when the shard is filed under a different key than it declares', async () => {
    writeRaw('BCIN-1', JSON.stringify({
      schema_version: DESIGN_SHARD_SCHEMA_VERSION, feature_key: 'BCIN-2', entry: { design_ingestion: 'skipped' },
    }))
    await expect(readDesignShard(dir, 'BCIN-1')).rejects.toThrow(/DESIGN_MAP_SHARD_KEY_MISMATCH/)
  })

  it('throws on an unknown design_ingestion value', async () => {
    writeRaw('BCIN-1', JSON.stringify({
      schema_version: DESIGN_SHARD_SCHEMA_VERSION, feature_key: 'BCIN-1', entry: { design_ingestion: 'maybe' },
    }))
    await expect(readDesignShard(dir, 'BCIN-1')).rejects.toThrow(/DESIGN_MAP_INVALID_INGESTION/)
  })

  it('throws when a non-http seed url was persisted', async () => {
    writeRaw('BCIN-1', JSON.stringify({
      schema_version: DESIGN_SHARD_SCHEMA_VERSION,
      feature_key: 'BCIN-1',
      entry: { design_ingestion: 'ingest', seed_confluence_url: 'javascript:alert(1)' },
    }))
    await expect(readDesignShard(dir, 'BCIN-1')).rejects.toThrow(/DESIGN_MAP_INVALID_SEED_URL/)
  })
})

describe('persistDesignDecision', () => {
  it('refuses an ingest decision with no url — that is not an answer', async () => {
    await expect(persistDesignDecision(dir, 'BCIN-1', {
      design_ingestion: DESIGN_INGESTION.INGEST, decided_by: 'op', decided_at: '2026-07-28T00:00:00.000Z',
    })).rejects.toThrow(/DESIGN_MAP_INCOMPLETE_DECISION/)
  })

  it('refuses a skip with no signature — a skip is an operator decision', async () => {
    await expect(persistDesignDecision(dir, 'BCIN-1', {
      design_ingestion: DESIGN_INGESTION.SKIPPED, decided_at: '2026-07-28T00:00:00.000Z',
    })).rejects.toThrow(/DESIGN_MAP_INCOMPLETE_DECISION/)
  })

  it('leaves the shard byte-identical when a later write is rejected', async () => {
    await persistDesignDecision(dir, 'BCIN-1', {
      design_ingestion: DESIGN_INGESTION.SKIPPED, decided_by: 'op', decided_at: '2026-07-28T00:00:00.000Z',
    })
    const before = readFileSync(join(dir, 'BCIN-1.json'), 'utf8')
    await expect(persistDesignDecision(dir, 'BCIN-1', {
      design_ingestion: 'nonsense', decided_by: 'op', decided_at: '2026-07-28T00:00:00.000Z',
    })).rejects.toThrow()
    expect(readFileSync(join(dir, 'BCIN-1.json'), 'utf8')).toBe(before)
  })

  it('a later --confluence-url overwrites an earlier skip', async () => {
    await persistDesignDecision(dir, 'BCIN-1', {
      design_ingestion: DESIGN_INGESTION.SKIPPED, decided_by: 'op', decided_at: '2026-07-28T00:00:00.000Z',
    })
    await persistDesignDecision(dir, 'BCIN-1', {
      design_ingestion: DESIGN_INGESTION.INGEST,
      seed_confluence_url: 'https://x.atlassian.net/wiki/spaces/T/pages/2/D',
      decided_by: 'op', decided_at: '2026-07-29T00:00:00.000Z',
    })
    const entry = await readDesignShard(dir, 'BCIN-1')
    expect(entry.design_ingestion).toBe('ingest')
    expect(entry.seed_confluence_url).toContain('/pages/2/')
  })
})

describe('readAllDesignShards', () => {
  it('returns an empty map when the directory does not exist', async () => {
    await expect(readAllDesignShards(join(dir, 'nope'))).resolves.toEqual({ features: {} })
  })

  it('lists every shard, keyed and sorted', async () => {
    for (const key of ['BCIN-2', 'BCIN-1']) {
      await persistDesignDecision(dir, key, {
        design_ingestion: DESIGN_INGESTION.SKIPPED, decided_by: 'op', decided_at: '2026-07-28T00:00:00.000Z',
      })
    }
    const all = await readAllDesignShards(dir)
    expect(Object.keys(all.features)).toEqual(['BCIN-1', 'BCIN-2'])
  })

  it('fails closed when any one shard is corrupt', async () => {
    await persistDesignDecision(dir, 'BCIN-1', {
      design_ingestion: DESIGN_INGESTION.SKIPPED, decided_by: 'op', decided_at: '2026-07-28T00:00:00.000Z',
    })
    writeRaw('BCIN-2', 'nope')
    await expect(readAllDesignShards(dir)).rejects.toThrow(/DESIGN_MAP_SHARD_MALFORMED/)
  })
})
