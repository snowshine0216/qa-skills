// skills/qa-plan-gap-miner/scripts/test/loadExistingPatterns.test.mjs
import { describe, it, expect, beforeEach, afterEach } from 'vitest'
import { mkdtempSync, mkdirSync, writeFileSync, rmSync, existsSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import * as fs from 'node:fs'
import { loadExistingPatterns } from '../lib/loadExistingPatterns.mjs'

let dir
beforeEach(() => { dir = mkdtempSync(join(tmpdir(), 'gap-miner-load-')) })
afterEach(() => { rmSync(dir, { recursive: true, force: true }) })

const article = (id, status) => `---
type: cross_functional
pattern_id: ${id}
status: ${status}
title: "Stub"
---
body`

describe('loadExistingPatterns (AC-P0-3)', () => {
  it('returns ids + statuses for three articles, excluding _template.md', () => {
    writeFileSync(join(dir, 'xf_a.md'), article('xf_a', 'published'))
    writeFileSync(join(dir, 'xf_b.md'), article('xf_b', 'draft'))
    writeFileSync(join(dir, 'xf_c.md'), article('xf_c', 'published'))
    writeFileSync(join(dir, '_template.md'), '---\nfoo: bar\n---\n')
    const out = loadExistingPatterns(dir, fs)
    expect(out.patternIds.sort()).toEqual(['xf_a', 'xf_b', 'xf_c'])
    expect(out.statuses).toEqual({ xf_a: 'published', xf_b: 'draft', xf_c: 'published' })
  })

  it('returns empty for missing knowledge dir', () => {
    const out = loadExistingPatterns(join(dir, 'nonexistent'), fs)
    expect(out).toEqual({ patternIds: [], statuses: {} })
  })

  it('is deterministic: repeated calls produce identical output', () => {
    writeFileSync(join(dir, 'xf_a.md'), article('xf_a', 'published'))
    const a = loadExistingPatterns(dir, fs)
    const b = loadExistingPatterns(dir, fs)
    expect(a).toEqual(b)
  })
})
