import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import { dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const skillRoot = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..', '..')
const DOC = resolve(skillRoot, 'references', 'proving-run-blockers.md')

describe('references/proving-run-blockers.md', () => {
  it('pins proving-run Jenkins Binding, ConfigFile reset, and scriptPath fill', () => {
    const doc = readFileSync(DOC, 'utf8')
    expect(doc).toContain('ExtraArgs')
    expect(doc).toContain('ConfigFile')
    expect(doc).toContain('CustomApp')
    expect(doc).toContain('properties')
    expect(doc).toContain('scriptPath')
    expect(doc).toContain('config.xml')
  })

  it('pins local-run spawn buffer, main-root, and folder Library surfaces', () => {
    const doc = readFileSync(DOC, 'utf8')
    expect(doc).toMatch(/maxBuffer|\b64\b/)
    expect(doc).toContain('QA_SKILLS_MAIN_ROOT')
    expect(doc).toMatch(/More/)
    expect(doc).toContain('library-item-info-edit-description')
    expect(doc).toMatch(/folder tree|scrollElement|viewport/)
    expect(doc).toMatch(/object ids/i)
  })
})
