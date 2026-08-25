import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import { dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const skillRoot = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..', '..')
const DOC = resolve(skillRoot, 'references', 'local-green.md')

describe('references/local-green.md', () => {
  it('records the ticket 10 command and green bar', () => {
    const doc = readFileSync(DOC, 'utf8')
    expect(doc).toContain('HEADLESS=1')
    expect(doc).toContain('npm run regression')
    expect(doc).toContain('specs/regression/config/ItemInfo_Description.config.xml')
    expect(doc).toMatch(/--params\.credentials\.password=\s*$/m)
    expect(doc).toContain('tests/wdio')
    const fence = doc.match(/```[\s\S]*?```/)?.[0] ?? ''
    expect(fence).toContain('HEADLESS=1 npm run regression --')
    expect(fence).not.toContain('--tcList')
    expect(fence).not.toContain('spectre.enable=false')
  })

  it('points at the 64MiB spawn buffer and folder-tree scroll practice', () => {
    const doc = readFileSync(DOC, 'utf8')
    expect(doc).toMatch(/proving-run-blockers|64MiB|64 \* 1024/)
    expect(doc).toMatch(/_03|_04|folder/)
  })
})
