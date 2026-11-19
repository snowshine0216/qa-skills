import { describe, it, expect } from 'vitest'
import { mkdtempSync, mkdirSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { evidenceGuidsOf } from '../../lib/judgment/outputIo.mjs'

// Live ReportEditor run: judges read the saved console the input references (DiagTrace lines) and quoted
// attribute GUIDs from it. Resume collects GUIDs from those evidence files for the validator.
describe('evidenceGuidsOf', () => {
  const runDir = () => {
    const dir = mkdtempSync(join(tmpdir(), 'ar-evidence-'))
    mkdirSync(join(dir, 'evidence/_consoles'), { recursive: true })
    writeFileSync(join(dir, 'evidence/_consoles/Job_23.txt'), '[DiagTrace] GET api/attributes/6F755182D94C825C72FA5E8D9893E8CA/elements → 500\n')
    return dir
  }
  const input = (path) => ({ cases: [{ caseId: 'c1', evidence: [{ kind: 'console-excerpt', path, sha256: 'x' }] }] })

  it('returns the GUIDs found in console evidence files the input references (upper-cased)', async () => {
    const guids = await evidenceGuidsOf(runDir(), input('evidence/_consoles/Job_23.txt'))
    expect([...guids]).toEqual(['6F755182D94C825C72FA5E8D9893E8CA'])
  })

  it('ignores paths outside the run folder and missing files', async () => {
    const dir = runDir()
    expect((await evidenceGuidsOf(dir, input('../outside.txt'))).size).toBe(0)
    expect((await evidenceGuidsOf(dir, input('/etc/hosts'))).size).toBe(0)
    expect((await evidenceGuidsOf(dir, input('evidence/_consoles/missing.txt'))).size).toBe(0)
  })
})
