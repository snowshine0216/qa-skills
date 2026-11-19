// The extract phase saves each console's redacted copy and judges only ever see that copy:
// a run over the self-test fixtures, one console with an unmasked env-line password.
import { describe, it, expect, afterAll } from 'vitest'
import { createHash } from 'node:crypto'
import { existsSync, mkdtempSync, readFileSync, readdirSync, realpathSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { runCommand } from '../../lib/cli/runCommand.mjs'
import { evidenceGuidsOf } from '../../lib/judgment/outputIo.mjs'
import { fakeJenkins, pipelineDeps, runDirOf } from '../cli/pipelineFixture.mjs'

const CI_PW = 'unmasked-CI-pw'
const roots = []
afterAll(() => roots.forEach((r) => rmSync(r, { recursive: true, force: true })))

const leakyJenkins = () => {
  const real = fakeJenkins()
  return { ...real, console: async (name, n) => (await real.console(name, n)).replace('--params.credentials.password= ', `--params.credentials.password='${CI_PW}' `) }
}

const readJson = (path) => JSON.parse(readFileSync(path, 'utf8'))
const sha256 = (text) => createHash('sha256').update(text).digest('hex')

describe('extract phase: the redacted console copy', () => {
  it('cases and judge inputs reference only the redacted copy, which has no password; GUID evidence still found', async () => {
    const root = realpathSync(mkdtempSync(join(tmpdir(), 'ar-execute-')))
    roots.push(root)
    const out = await runCommand(['--profile', 'reporteditor'], { ...pipelineDeps(root), makeJenkinsIo: () => leakyJenkins() })
    expect(out.state).toBe('awaiting-judgment')
    const dir = runDirOf(root)
    const cases = readdirSync(join(dir, 'cases')).map((f) => readJson(join(dir, 'cases', f)))
    const consoleEntries = cases.flatMap((c) => c.evidence.filter((e) => e.kind === 'console-excerpt'))
    expect(consoleEntries.length).toBeGreaterThan(0)
    for (const e of consoleEntries) {
      expect(e.path).toMatch(/^evidence\/_consoles\/.+\.redacted\.txt$/)
      const text = readFileSync(join(dir, e.path), 'utf8')
      expect(sha256(text)).toBe(e.sha256)
      expect(text).not.toContain(CI_PW)
    }
    expect(existsSync(join(dir, 'evidence/_consoles/LibraryWeb_Report_DerivedElements_23.txt'))).toBe(true)
    const inputs = readdirSync(join(dir, 'judgment/in')).map((f) => readFileSync(join(dir, 'judgment/in', f), 'utf8'))
    expect(inputs.join('\n')).not.toContain(CI_PW)
    expect(inputs.join('\n')).not.toMatch(/_consoles\/[^"]*(?<!\.redacted)\.txt"/)
    const guids = await Promise.all(inputs.map((t) => evidenceGuidsOf(dir, JSON.parse(t))))
    expect(guids.some((g) => g.has('A4C8722111E7BDA43EAE0080EF25C3BD'))).toBe(true)
  })
})
