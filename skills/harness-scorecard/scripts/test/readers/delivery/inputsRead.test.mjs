import { mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { DEFAULT_CONFIG_PATH, loadDeliveryInputs, readReleaseLines } from '../../../lib/readers/delivery/inputsRead.mjs'

describe('delivery inputs at the I/O edge (real temp dirs)', () => {
  let dir
  beforeEach(() => { dir = mkdtempSync(join(tmpdir(), 'hs-delivery-inputs-')) })
  afterEach(() => rmSync(dir, { recursive: true, force: true }))

  it('a missing releases file is no lines; a bad JSON line is skipped', () => {
    expect(readReleaseLines(dir)).toEqual([])
    writeFileSync(join(dir, 'delivery-releases.jsonl'), '{"action":"add","release":"27.1"}\n{oops\n\n{"action":"remove","release":"26.12"}\n')
    expect(readReleaseLines(dir)).toEqual([{ action: 'add', release: '27.1' }, { action: 'remove', release: '26.12' }])
  })

  it('the committed config validates; tracked = defaults replayed with the file', () => {
    writeFileSync(join(dir, 'delivery-releases.jsonl'), '{"action":"add","release":"27.1"}\n')
    const inputs = loadDeliveryInputs({ configPath: DEFAULT_CONFIG_PATH, dataDir: dir })
    expect(inputs).toMatchObject({ configErrors: [], tracked: ['26.12', '27.1'] })
    expect(inputs.config.owners.length).toBeGreaterThan(0)
  })

  it('an unreadable or invalid config gives config null with its errors and no tracked list', () => {
    expect(loadDeliveryInputs({ configPath: join(dir, 'missing.json'), dataDir: dir })).toEqual({ config: null, configErrors: ['config'], tracked: [] })
    writeFileSync(join(dir, 'bad.json'), JSON.stringify({ defaultReleases: ['26.12'], owners: [] }))
    expect(loadDeliveryInputs({ configPath: join(dir, 'bad.json'), dataDir: dir }).configErrors).toContain('owners')
  })
})
