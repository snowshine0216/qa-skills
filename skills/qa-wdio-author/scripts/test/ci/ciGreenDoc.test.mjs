import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import { dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const skillRoot = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..', '..')
const DOC = resolve(skillRoot, 'references', 'ci-green.md')

describe('references/ci-green.md', () => {
  it('records this POST Location, SUCCESS + identity, one trigger, and CI-red', () => {
    const doc = readFileSync(DOC, 'utf8')
    expect(doc).toContain('Location')
    expect(doc).toContain('SUCCESS')
    expect(doc).toContain('ParametersAction')
    expect(doc).toMatch(/one trigger/i)
    expect(doc).toMatch(/configured CI label|defaults\.ci_label/)
    expect(doc).not.toContain('web_dossier_ci')
    expect(doc).toContain('lastSuccessfulBuild')
    expect(doc).toContain('queue.items[0]')
    expect(doc).toMatch(/\bAllure\b/)
    expect(doc).not.toContain('👉✅')
    expect(doc).toContain('Tester')
    expect(doc).toContain('TestURL')
    expect(doc).toContain('Password')
    expect(doc).toContain('ExtraArgs')
    expect(doc).toMatch(/finalize/i)
    expect(doc).not.toContain('ItemInfo_Description')
    expect(doc).not.toContain('BCED-5250')
    expect(doc).not.toMatch(/WDIO_BRANCH/)
  })

  it('records stored ConfigFile snapshot at POST and Jenkinsfile properties reset', () => {
    const doc = readFileSync(DOC, 'utf8')
    expect(doc).toContain('properties')
    expect(doc).toMatch(/stored ConfigFile/i)
    expect(doc).not.toContain('proving-run-blockers.md')
    expect(doc).toMatch(/ExtraArgs Binding/)
    expect(doc).toMatch(/ci\.config_file/)
    expect(doc).not.toMatch(/config basename/i)
    expect(doc).toMatch(/ci\.head|trigger head/i)
    expect(doc).toMatch(/tcList/)
  })
})
