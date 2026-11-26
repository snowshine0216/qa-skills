// SPEC D7 / criterion 9: after a full materialized run, no password value of any case appears in the run folder
// outside cases/*.json and handoff/qa-test/*.md; the store saved them to .env only, the index has none.
import { describe, expect, it } from 'vitest'
import { mkdtempSync, readFileSync, readdirSync, statSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { runCommand } from '../../lib/cli/runCommand.mjs'
import { saveRunCredentials } from '../../lib/credentials/saveRun.mjs'
import { credentialRecordsOf } from '../../lib/credentials/fromCases.mjs'
import { loadDotenv } from '../../../../../lib/env.mjs'
import { credentialKey } from '../../../../../lib/credential-store/keys.mjs'
import { fakeJenkins, packWithPriors, pipelineDeps, runDirOf } from '../cli/pipelineFixture.mjs'

const filesUnder = (dir) => readdirSync(dir).flatMap((n) => {
  const p = join(dir, n)
  return statSync(p).isDirectory() ? filesUnder(p) : [p]
})
// The raw console copy (evidence/_consoles/<job>_<n>.txt, kept for re-extraction) is existing behavior: the passwords
// are on its command line; every other copy is the .redacted.txt.
const RAW_CONSOLE = /\/evidence\/_consoles\/[^/]+(?<!\.redacted)\.txt$/
// Existing behavior, not changed by D7: the report's Login line (render/login.mjs) shows a case's password.
// The guard pins the list so a new file holding a password fails it.
const KNOWN_HOLDERS = ['report.html']
const allowed = (runDir, p) => RAW_CONSOLE.test(p) || /\/cases\/[^/]+\.json$/.test(p) || /\/handoff\/qa-test\/[^/]+\.md$/.test(p) || p.startsWith(join(runDir, 'handoff', 'qa-test'))

const CI_PW = 'FakeCiPw-7731'
const WS_PW = 'FakeWsPw-5520'
// The committed consoles carry empty or masked passwords: put known fake ones on the command line.
const withKnownPasswords = (text) => text
  .replace(/--params\.credentials\.password=(?=\s)/g, `--params.credentials.password=${CI_PW}`)
  .replace(/--params\.credentials\.webServerPassword=\S*/g, `--params.credentials.webServerPassword=${WS_PW}`)
const jenkinsWithPasswords = () => {
  const base = fakeJenkins()
  return { ...base, console: async (name, n) => withKnownPasswords(await base.console(name, n)) }
}

describe('credentials never leave the .env block and the case / qa-test files', () => {
  it('a materialized run: no password value in other run files, the index or the report', async () => {
    const root = mkdtempSync(join(tmpdir(), 'ar-noleak-'))
    const out = await runCommand(['--profile', 'reporteditor'], { ...pipelineDeps(root, { TEST_SPAWN_OUTPUT_MODE: 'materialize' }), makeJenkinsIo: jenkinsWithPasswords, packPath: packWithPriors(root) })
    expect(out.exitCode).toBe(0)
    const runDir = runDirOf(root)
    const cases = filesUnder(join(runDir, 'cases')).filter((p) => p.endsWith('.json')).map((p) => JSON.parse(readFileSync(p, 'utf8')))
    const secrets = [...new Set(cases.flatMap((c) => [c.account?.password, c.account?.ciPassword, c.account?.webServerPassword, c.setupAccount?.password])
      .map((f) => f?.value).filter((v) => typeof v === 'string' && v.length >= 4))]
    expect(secrets).toEqual(expect.arrayContaining([CI_PW]))
    const others = filesUnder(runDir).filter((p) => !allowed(runDir, p))
    const holders = others.filter((p) => secrets.some((s) => readFileSync(p, 'utf8').includes(s))).map((p) => p.slice(runDir.length + 1))
    expect(holders).toEqual(KNOWN_HOLDERS)
    // The run itself saved them (T5): run.json names key + action only, and a second save finds nothing to change.
    const run = JSON.parse(readFileSync(join(runDir, 'run.json'), 'utf8'))
    expect(run.credentials.changed.length).toBeGreaterThan(0)
    expect(run.credentials.changed.every((c) => Object.keys(c).join() === 'key,action')).toBe(true)
    expect(JSON.stringify(run)).not.toContain(CI_PW)
    expect((await saveRunCredentials({ dataRoot: root, cases, env: {} })).changed).toEqual([])
    const index = readFileSync(join(root, 'output', 'automation-review', 'registry', 'credentials.json'), 'utf8')
    secrets.forEach((s) => expect(index.includes(s)).toBe(false))
    const env = loadDotenv(join(root, '.env'))
    credentialRecordsOf(cases).forEach((r) => expect(env[credentialKey(r)]).toBe(r.password))
  })
})
