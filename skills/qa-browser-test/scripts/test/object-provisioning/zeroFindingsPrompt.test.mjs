// Unit coverage for zeroFindingsPrompt.mjs — the Stage-5 "you owe me findings"
// re-dispatch, extracted from runObjectCreation. The path-resolution asymmetry
// and the result_path/object_result_path aliasing were both unpinned: the three
// existing integration cases assert only that a manifest is or is not written.
import { describe, it, expect } from 'vitest'
import { mkdtempSync, mkdirSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import {
  isZeroFindingMeta,
  zeroFindingResultPath,
  selectZeroFindingEntries,
  buildFindingsPromptManifest,
  collectZeroFindingObjectEntries,
} from '../../lib/object-provisioning/zeroFindingsPrompt.mjs'

const newRunDir = () => mkdtempSync(join(tmpdir(), 'qbt-zero-findings-'))

describe('isZeroFindingMeta', () => {
  it('is true for zero findings with no nothing_durable declaration', () => {
    expect(isZeroFindingMeta({ findings_captured: 0 })).toBe(true)
    expect(isZeroFindingMeta({ findings_captured: 0, nothing_durable: false })).toBe(true)
  })

  it('is false once nothing_durable is declared true', () => {
    expect(isZeroFindingMeta({ findings_captured: 0, nothing_durable: true })).toBe(false)
  })

  it('is false for any non-zero finding count', () => {
    expect(isZeroFindingMeta({ findings_captured: 1 })).toBe(false)
  })

  it('is false when findings_captured is absent — an unstamped meta owes nothing', () => {
    expect(isZeroFindingMeta({})).toBe(false)
  })
})

describe('zeroFindingResultPath', () => {
  it('joins the run-relative result_path onto runDir', () => {
    expect(zeroFindingResultPath('/run', { result_path: 'objects/alpha/result.md' }))
      .toBe(join('/run', 'objects/alpha/result.md'))
  })

  it('returns the legacy object_result_path UNCHANGED — it was written absolute, never joined', () => {
    expect(zeroFindingResultPath('/run', { object_result_path: '/elsewhere/alpha.md' }))
      .toBe('/elsewhere/alpha.md')
  })

  it('prefers result_path when a meta carries both', () => {
    expect(zeroFindingResultPath('/run', { result_path: 'objects/a/result.md', object_result_path: '/legacy/a.md' }))
      .toBe(join('/run', 'objects/a/result.md'))
  })

  it('is null when the meta names no result at all', () => {
    expect(zeroFindingResultPath('/run', {})).toBeNull()
  })
})

describe('selectZeroFindingEntries', () => {
  it('drops entries with no meta on disk, and keeps input order', () => {
    expect(selectZeroFindingEntries('/run', [
      { name: 'missing', meta: null },
      { name: 'owes', meta: { findings_captured: 0, object_result_path: '/r/owes.md' } },
      { name: 'clean', meta: { findings_captured: 3 } },
      { name: 'declared', meta: { findings_captured: 0, nothing_durable: true } },
    ])).toEqual([{ object_name: 'owes', object_result_path: '/r/owes.md' }])
  })
})

describe('buildFindingsPromptManifest', () => {
  it('tags the manifest as a stage_5_objects findings prompt', () => {
    const manifest = buildFindingsPromptManifest([])
    expect(manifest.type).toBe('findings_prompt')
    expect(manifest.scope).toBe('stage_5_objects')
    expect(manifest.items).toEqual([])
  })

  it('emits result_path and object_result_path as aliases of the SAME value', () => {
    const [item] = buildFindingsPromptManifest([
      { object_name: 'alpha', object_result_path: '/run/objects/alpha/result.md' },
    ]).items
    expect(item.result_path).toBe('/run/objects/alpha/result.md')
    expect(item.object_result_path).toBe(item.result_path)
  })

  it('emits an explicit null path rather than omitting the key', () => {
    const [item] = buildFindingsPromptManifest([{ object_name: 'alpha', object_result_path: null }]).items
    expect(item).toEqual({ object_name: 'alpha', result_path: null, object_result_path: null })
    expect('result_path' in item).toBe(true)
  })
})

describe('collectZeroFindingObjectEntries', () => {
  it('reads the canonical per-unit meta at objects/<name>/meta.json', async () => {
    const runDir = newRunDir()
    mkdirSync(join(runDir, 'objects', 'alpha'), { recursive: true })
    writeFileSync(join(runDir, 'objects', 'alpha', 'meta.json'), JSON.stringify({ findings_captured: 0, result_path: 'objects/alpha/result.md' }))

    expect(await collectZeroFindingObjectEntries(runDir, [{ name: 'alpha' }]))
      .toEqual([{ object_name: 'alpha', object_result_path: join(runDir, 'objects/alpha/result.md') }])
  })

  it('falls back to the legacy flat object_meta_<name>.json when no canonical meta exists', async () => {
    const runDir = newRunDir()
    writeFileSync(join(runDir, 'object_meta_alpha.json'), JSON.stringify({ findings_captured: 0, object_result_path: '/legacy/alpha.md' }))

    expect(await collectZeroFindingObjectEntries(runDir, [{ name: 'alpha' }]))
      .toEqual([{ object_name: 'alpha', object_result_path: '/legacy/alpha.md' }])
  })

  it('the canonical meta WINS over a stale legacy file sitting beside it', async () => {
    const runDir = newRunDir()
    mkdirSync(join(runDir, 'objects', 'alpha'), { recursive: true })
    // Canonical says the findings were captured; the stale legacy file still says zero.
    writeFileSync(join(runDir, 'objects', 'alpha', 'meta.json'), JSON.stringify({ findings_captured: 4 }))
    writeFileSync(join(runDir, 'object_meta_alpha.json'), JSON.stringify({ findings_captured: 0, object_result_path: '/legacy/alpha.md' }))

    expect(await collectZeroFindingObjectEntries(runDir, [{ name: 'alpha' }])).toEqual([])
  })

  it('skips objects with no meta at all, and preserves the caller\'s item order', async () => {
    const runDir = newRunDir()
    for (const name of ['beta', 'alpha']) {
      mkdirSync(join(runDir, 'objects', name), { recursive: true })
      writeFileSync(join(runDir, 'objects', name, 'meta.json'), JSON.stringify({ findings_captured: 0 }))
    }

    expect(await collectZeroFindingObjectEntries(runDir, [{ name: 'beta' }, { name: 'nometa' }, { name: 'alpha' }]))
      .toEqual([
        { object_name: 'beta', object_result_path: null },
        { object_name: 'alpha', object_result_path: null },
      ])
  })
})
