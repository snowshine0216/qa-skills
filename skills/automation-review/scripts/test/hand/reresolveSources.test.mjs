// F1e spec sources (coordinator decision 1): read-only supplement from the test repo and the save
// into this run's evidence. The hand-level paths are in reresolveIo.test.mjs.
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { saveSources, supplementRaw } from '../../lib/hand/reresolveSources.mjs'

const raw = (files) => ({ job: 'J', build: { number: 1 }, specSources: { commit: 'a'.repeat(40), sha8: 'aaaaaaaa', files, missing: {}, error: null } })

describe('supplementRaw', () => {
  it('without a git io, or with complete sources, the raw is returned unchanged', async () => {
    const r = raw({})
    expect(await supplementRaw(r, { git: null, specRoot: 'tests/wdio' })).toBe(r)
    const full = raw({ 'tests/wdio/pageObjects/library/LibraryPage.js': {}, 'tests/wdio/pageObjects/base/BasePage.js': {} })
    expect(await supplementRaw(full, { git: { hasCommit: async () => { throw new Error('not asked') } }, specRoot: 'tests/wdio' })).toBe(full)
  })
})

describe('saveSources', () => {
  let dir
  beforeEach(() => { dir = mkdtempSync(join(tmpdir(), 'ar-src-')) })
  afterEach(() => rmSync(dir, { recursive: true, force: true }))

  it('never overwrites a file this run already holds with other bytes (a warning, not listed)', async () => {
    const file = 'evidence/_spec/aaaaaaaa/tests/wdio/a.js'
    mkdirSync(dirname(join(dir, file)), { recursive: true })
    writeFileSync(join(dir, file), 'this run')
    const out = await saveSources(dir, [{ file, text: 'other', sha256: 'x', from: 'p:2026-11-18' }])
    expect(out).toEqual({ sources: [], warnings: [`hand: ${file} in this run differs from the copy of p:2026-11-18; kept this run's`] })
    expect(readFileSync(join(dir, file), 'utf8')).toBe('this run')
  })
})
