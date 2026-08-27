import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import { dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const skillRoot = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..', '..')
const DOC = resolve(skillRoot, 'references', 'local-green.md')

describe('references/local-green.md', () => {
  it('records the contract-driven command and green bar', () => {
    const doc = readFileSync(DOC, 'utf8')
    expect(doc).toContain('HEADLESS=1')
    expect(doc).toContain('npm run regression')
    expect(doc).toContain('tests/wdio')
    expect(doc).toMatch(/--params\.credentials\.password=\s*$/m)
    const fence = doc.match(/```[\s\S]*?```/)?.[0] ?? ''
    expect(fence).toContain('HEADLESS=1 npm run regression --')
    expect(fence).toContain('--xml=')
    expect(fence).toContain('--baseUrl=')
    expect(fence).not.toContain('--tcList')
    expect(fence).not.toContain('spectre.enable=false')
    expect(fence).not.toMatch(/ItemInfo/)
    expect(fence).not.toMatch(/BCED-5250/)
  })

  it('points at the 64MiB spawn buffer and per-case 👉✅', () => {
    const doc = readFileSync(DOC, 'utf8')
    expect(doc).toMatch(/64MiB|64 \* 1024|maxBuffer/)
    expect(doc).toContain('👉✅')
    expect(doc).not.toMatch(/ItemInfo/)
    expect(doc).not.toMatch(/BCED-5250/)
    expect(doc).not.toMatch(/_03|_04/)
  })
})
