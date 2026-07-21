import { describe, it, expect } from 'vitest'
import { readFileSync, existsSync, readdirSync } from 'node:fs'
import { resolve, dirname, join, basename } from 'node:path'
import { fileURLToPath } from 'node:url'

const REF = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..', '..', 'references')

describe('spine reference files', () => {
  it('interrogation-taxonomy.md lists the product-specific platform-leg values', () => {
    const t = readFileSync(join(REF, 'interrogation-taxonomy.md'), 'utf8')
    for (const v of ['Library', 'BI Web', 'Workstation', 'iOS', 'Android']) expect(t).toContain(v)
  })
  // ADR 0025 §6: the single parity-map.json document was replaced by
  // per-feature SHARDS at references/parity-map/<KEY>.json (read-only here —
  // by explicit literal path, same as parityMapBcin8337.test.mjs; never
  // through resolveParityMapDir/the store). Every committed shard must parse,
  // declare schema_version 1, and be filed under its own feature_key — the
  // filename IS the lookup key (parityMapStore.shardPathFor), so a mismatch
  // would silently misfile a feature's persisted answer under a neighbor.
  it('every references/parity-map/*.json shard is schema_version 1 and filed under its own feature_key', () => {
    const dir = join(REF, 'parity-map')
    expect(existsSync(dir)).toBe(true)
    const shardFiles = readdirSync(dir).filter((f) => f.endsWith('.json'))
    expect(shardFiles.length).toBeGreaterThan(0)
    for (const file of shardFiles) {
      const doc = JSON.parse(readFileSync(join(dir, file), 'utf8'))
      expect(doc.schema_version, file).toBe(1)
      expect(doc.feature_key, file).toBe(basename(file, '.json'))
    }
  })
})
