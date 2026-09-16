import { describe, it, expect, beforeEach, afterEach } from 'vitest'
import { mkdtempSync, mkdirSync, writeFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { enrichObjectsManifest, mergeObjectRecord } from '../../lib/run-reporting/objectRecordEnrichment.mjs'
import { resolveUses } from '../../lib/run-reporting/reproReportBuilder.mjs'

const OBJECT_ID = 'CE96279168440DB5893D4AA70911AEEA'
const PROJECT_ID = 'B7CA92F04B9FAE8D941C3E9B7E0CD754'
const SOURCE_OID = '3F1269F1174613C42C4853BE491D0F98'
const OPEN_URL = `https://tec-l-1183620.labs.microstrategy.com/MicroStrategyLibrary/app/${PROJECT_ID}/${OBJECT_ID}/edit`
const RESULT_PATH = 'objects/RPT_S36_AddRF/result.json'

function liveResult() {
  return {
    object_id: OBJECT_ID,
    open_url: OPEN_URL,
    folder_path: 'Shared Reports/BCIN-9446',
    source_oid: SOURCE_OID,
  }
}

function shardEntry(overrides = {}) {
  return {
    name: 'RPT_S36_AddRF',
    object_type: 'report',
    target_location: '/Shared Reports/BCIN-9446/',
    when_to_use: 'Exclusive File > Save clone',
    result_path: RESULT_PATH,
    ...overrides,
  }
}

function objectsManifest(strategy_objects) {
  return { strategy_objects, standalone_files: [] }
}

let runDir
beforeEach(() => { runDir = mkdtempSync(join(tmpdir(), 'qbt-object-enrich-')) })
afterEach(() => { rmSync(runDir, { recursive: true, force: true }) })

describe('enrichObjectsManifest + resolveUses', () => {
  it('enrichObjectsManifest follows result_path so resolveUses yields object_id, open_url and project_id', async () => {
    mkdirSync(join(runDir, 'objects', 'RPT_S36_AddRF'), { recursive: true })
    writeFileSync(join(runDir, RESULT_PATH), JSON.stringify(liveResult()), 'utf8')
    const objects = objectsManifest([shardEntry()])

    const enriched = await enrichObjectsManifest({ runDir, objects })
    const resolved = resolveUses(['RPT_S36_AddRF'], enriched)[0]

    expect(resolved.object_id).toBe(OBJECT_ID)
    expect(resolved.project_id).toBe(PROJECT_ID)
    expect(resolved.open_url.endsWith('/edit')).toBe(true)
    expect(resolved.role).toBe('Exclusive File > Save clone')
    expect(resolved.identity_source).toBe('object_result')
    expect(resolved.folder_path).toBe('Shared Reports/BCIN-9446')
    expect(resolved.source_oid).toBe(SOURCE_OID)
  })

  it('missing result_path file yields manifest_only identity and does not reject', async () => {
    const objects = objectsManifest([shardEntry({ result_path: 'objects/missing/result.json' })])
    const enriched = await enrichObjectsManifest({ runDir, objects })
    const resolved = resolveUses(['RPT_S36_AddRF'], enriched)[0]
    expect(resolved.identity_source).toBe('manifest_only')
    expect(resolved.object_id == null).toBe(true)
  })
})

describe('mergeObjectRecord', () => {
  it('returns a new object and does not mutate entry', () => {
    const entry = shardEntry()
    const snapshot = structuredClone(entry)
    const merged = mergeObjectRecord({ entry, record: liveResult() })
    expect(merged).not.toBe(entry)
    expect(entry).toEqual(snapshot)
  })

  it('sets project_id null when open_url has no /app/<32hex>/ segment', () => {
    const merged = mergeObjectRecord({
      entry: shardEntry(),
      record: { ...liveResult(), open_url: 'https://example.test/MicroStrategyLibrary/edit' },
    })
    expect(merged.project_id).toBeNull()
    expect(merged.identity_source).toBe('object_result')
  })
})
