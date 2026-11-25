// delivery-releases.jsonl is append-only, one JSON line per change (SPEC-feature-delivery §3.1). Real temp dir.
import { mkdtempSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { appendReleaseChange } from '../../lib/ledger/deliveryReleasesFile.mjs'
import { readReleaseLines } from '../../lib/readers/delivery/inputsRead.mjs'

describe('appendReleaseChange', () => {
  let root
  beforeEach(() => { root = mkdtempSync(join(tmpdir(), 'fd-releases-file-')) })
  afterEach(() => rmSync(root, { recursive: true, force: true }))

  it('creates the data dir and appends one line per change, read back in order', () => {
    const dataDir = join(root, 'output', 'harness-scorecard')
    const add = { at: '2026-11-24T01:00:00.000Z', action: 'add', release: '27.1' }
    const remove = { at: '2026-11-24T02:00:00.000Z', action: 'remove', release: '26.12' }
    appendReleaseChange(dataDir, add)
    appendReleaseChange(dataDir, remove)
    const text = readFileSync(join(dataDir, 'delivery-releases.jsonl'), 'utf8')
    expect(text).toBe(`${JSON.stringify(add)}\n${JSON.stringify(remove)}\n`)
    expect(readReleaseLines(dataDir)).toEqual([add, remove])
  })
})
