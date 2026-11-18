import { describe, it, expect, beforeEach, afterEach } from 'vitest'
import { existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, realpathSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { validateCase, validateDecision, validateRunSummary } from '../../../../../lib/qa-review/index.mjs'
import { createProcessMutex } from '../../../../../lib/processMutex.mjs'
import { resumeCommand } from '../../lib/cli/resumeCommand.mjs'
import { runCommand } from '../../lib/cli/runCommand.mjs'
import { stubOutput } from '../../lib/judgment/materialize.mjs'
import { pipelineDeps, runDirOf } from './pipelineFixture.mjs'

let root
let dir
const readJson = (path) => JSON.parse(readFileSync(path, 'utf8'))
const deps = () => pipelineDeps(root)
const resume = () => resumeCommand(['--run', dir], deps())
const manifest = () => readJson(join(dir, 'judgment/manifest.json'))
const inputOf = (request) => readJson(join(dir, request.input))
const writeOut = (request, value) => {
  mkdirSync(dirname(join(dir, request.output)), { recursive: true })
  writeFileSync(join(dir, request.output), typeof value === 'string' ? value : JSON.stringify(value))
}
const writeStub = (request) => writeOut(request, stubOutput(inputOf(request)))
const runJson = () => readJson(join(dir, 'run.json'))
const cases = () => readdirSync(join(dir, 'cases')).map((f) => readJson(join(dir, 'cases', f)))
const casesOf = (request) => { const ids = new Set(inputOf(request).cases.map((c) => c.caseId)); return cases().filter((c) => ids.has(c.caseId)) }

beforeEach(async () => {
  root = realpathSync(mkdtempSync(join(tmpdir(), 'ar-resume-')))
  const out = await runCommand(['--profile', 'reporteditor'], deps())
  expect(out.state).toBe('awaiting-judgment')
  dir = runDirOf(root)
})
afterEach(() => rmSync(root, { recursive: true, force: true }))

describe('resume: outputs missing', () => {
  it('no judge output at all → exit 1 OUTPUTS_MISSING, nothing changed, the repair round not used', async () => {
    const before = readFileSync(join(dir, 'run.json'), 'utf8')
    const out = await resume()
    expect(out).toMatchObject({ exitCode: 1, error: 'OUTPUTS_MISSING', state: 'awaiting-judgment', requests: manifest().requests.length, missing: manifest().requests.length,
      manifest: join(dir, 'judgment/manifest.json') })
    expect(out.message).toMatch(/none of the \d+ judge outputs exist/)
    expect(out.spawnManifest).toBeUndefined()
    expect(readFileSync(join(dir, 'run.json'), 'utf8')).toBe(before)
    expect(existsSync(join(dir, 'judgment/repair'))).toBe(false)
  })
})

describe('resume: every output valid', () => {
  it('guards, assembles, records judged with the judge phase, renders → exit 0 rendered', async () => {
    manifest().requests.forEach(writeStub)
    const out = await resume()
    expect(out).toMatchObject({ exitCode: 0, command: 'resume', state: 'rendered', runDir: dir })
    expect(out.judgment).toMatchObject({ requests: manifest().requests.length, valid: manifest().requests.length, invalid: 0, repaired: 0 })
    const run = runJson()
    expect(run.history.map((h) => h.state).slice(-3)).toEqual(['awaiting-judgment', 'judged', 'rendered'])
    expect(run.phases.map((p) => p.name)).toEqual(['gather', 'extract', 'rules', 'judge', 'render'])
    expect(run.phases.find((p) => p.name === 'judge').startedAt).toBe(run.judgment.preparedAt)
    const all = cases()
    expect(all.every((c) => c.decision !== null && validateCase(c).ok && validateDecision(c.decision).ok)).toBe(true)
    const judged = all.filter((c) => /^(llm|guardrail):/.test(c.decision.decidedBy))
    expect(judged.length).toBe(readJson(join(dir, 'rules.json')).pending.length)
    expect(judged.every((c) => c.decision.versions.judge && c.decision.versions.model === 'sonnet' && c.decision.versions.synth === null)).toBe(true)
    expect(validateRunSummary(readJson(join(dir, 'review-summary.json'))).errors).toEqual([])
    expect(readFileSync(join(dir, 'report.html'), 'utf8')).not.toContain('pending judgment')
  })
})

describe('resume: the repair round', () => {
  it('a missing output (others present) → repair manifest for that group only, state awaiting-repair, SPAWN_MANIFEST + RESUME', async () => {
    const [first, ...rest] = manifest().requests
    rest.forEach(writeStub)
    const out = await resume()
    const repairPath = join(dir, 'judgment/repair/manifest.json')
    expect(out).toMatchObject({ exitCode: 0, state: 'awaiting-repair', spawnManifest: repairPath, resume: `bash skills/automation-review/scripts/run.sh resume --run ${dir}`,
      repair: { requests: 1, missing: 1, invalid: 0 } })
    const repair = readJson(repairPath)
    expect(repair.requests).toHaveLength(1)
    expect(repair.requests[0]).toMatchObject({ cluster: first.cluster, output: first.output, previous: null, errors: [`output: missing (${first.output})`] })
    expect(repair.requests[0].dispatch.args.task).toContain('Previous output: none (the output file was missing)')
    expect(runJson()).toMatchObject({ state: 'awaiting-repair', judgment: { repair: { manifest: 'judgment/repair/manifest.json', requests: 1, clusters: [first.cluster] } } })
  })

  it('an invalid output → its previous output kept under judgment/repair/, the errors named, then a fixed output renders', async () => {
    const [first, ...rest] = manifest().requests
    rest.forEach(writeStub)
    writeOut(first, { cluster: first.cluster, results: [] })
    const out = await resume()
    expect(out).toMatchObject({ state: 'awaiting-repair', repair: { requests: 1, missing: 0, invalid: 1 } })
    const slug = first.output.slice('judgment/out/'.length, -'.json'.length)
    const previous = `judgment/repair/${slug}.previous.json`
    expect(readJson(join(dir, previous))).toEqual({ cluster: first.cluster, results: [] })
    expect(existsSync(join(dir, first.output))).toBe(false)
    const request = readJson(join(dir, 'judgment/repair/manifest.json')).requests[0]
    expect(request.previous).toBe(previous)
    expect(request.errors[0]).toMatch(/^results: no result for /)
    expect(request.dispatch.args.task).toContain(`- ${request.errors[0]}`)

    writeStub(first)
    const done = await resume()
    expect(done).toMatchObject({ exitCode: 0, state: 'rendered', judgment: { repaired: 1, invalid: 0 } })
    expect(runJson().history.map((h) => h.state).slice(-4)).toEqual(['awaiting-judgment', 'awaiting-repair', 'judged', 'rendered'])
    expect(casesOf(first).every((c) => /^(llm|guardrail):/.test(c.decision.decidedBy) && c.decision.decidedBy !== 'guardrail:G4')).toBe(true)
  })

  it('still invalid after the repair round → every case of that group is G4 NOT ASSESSED with the first error', async () => {
    const [first, ...rest] = manifest().requests
    rest.forEach(writeStub)
    writeOut(first, 'not json at all')
    expect((await resume()).state).toBe('awaiting-repair')
    writeOut(first, { cluster: 'wrong', results: [] })
    const out = await resume()
    expect(out).toMatchObject({ exitCode: 0, state: 'rendered', judgment: { invalid: 1, repaired: 1 } })
    const g4 = casesOf(first)
    expect(g4.length).toBeGreaterThan(0)
    expect(g4.every((c) => c.decision.class === 'NOT ASSESSED' && c.decision.decidedBy === 'guardrail:G4')).toBe(true)
    expect(g4[0].prose.notes).toMatch(/^judge output invalid: cluster: must be "/)
    expect(g4.every((c) => validateCase(c).ok)).toBe(true)
  })

  it('awaiting-repair with no repair output written → exit 1 OUTPUTS_MISSING, still awaiting-repair', async () => {
    const [, ...rest] = manifest().requests
    rest.forEach(writeStub)
    await resume()
    const out = await resume()
    expect(out).toMatchObject({ exitCode: 1, error: 'OUTPUTS_MISSING', state: 'awaiting-repair', missing: 1, manifest: join(dir, 'judgment/repair/manifest.json') })
    expect(runJson().state).toBe('awaiting-repair')
  })
})

describe('resume --finalize (the scheduler, when a session ends mid-repair)', () => {
  const finalize = () => resumeCommand(['--run', dir, '--finalize'], deps())

  it('in awaiting-repair with no repair output: G4 "repair output missing" for that group, then judged → rendered', async () => {
    const [first, ...rest] = manifest().requests
    rest.forEach(writeStub)
    await resume()
    expect(runJson().state).toBe('awaiting-repair')
    const out = await finalize()
    expect(out).toMatchObject({ exitCode: 0, state: 'rendered', judgment: { invalid: 1, repaired: 1, finalized: true } })
    expect(runJson().history.map((h) => h.state).slice(-3)).toEqual(['awaiting-repair', 'judged', 'rendered'])
    const g4 = casesOf(first)
    expect(g4.length).toBeGreaterThan(0)
    expect(g4.every((c) => c.decision.decidedBy === 'guardrail:G4' && c.prose.notes === 'judge output invalid: repair output missing')).toBe(true)
    expect(cases().filter((c) => !casesOf(first).some((g) => g.caseId === c.caseId)).every((c) => c.decision.decidedBy !== 'guardrail:G4')).toBe(true)
  })

  it('in awaiting-repair with a still-invalid repair output: G4 with its first error', async () => {
    const [first, ...rest] = manifest().requests
    rest.forEach(writeStub)
    await resume()
    writeOut(first, { cluster: first.cluster, results: [] })
    const out = await finalize()
    expect(out).toMatchObject({ exitCode: 0, state: 'rendered' })
    expect(casesOf(first)[0].prose.notes).toMatch(/^judge output invalid: results: no result for /)
  })

  it('in awaiting-judgment is refused with a clear message and changes nothing', async () => {
    const before = readFileSync(join(dir, 'run.json'), 'utf8')
    const out = await finalize()
    expect(out).toMatchObject({ exitCode: 1, error: 'FINALIZE_NOT_ALLOWED', state: 'awaiting-judgment' })
    expect(out.message).toMatch(/first dispatch has not happened/)
    expect(readFileSync(join(dir, 'run.json'), 'utf8')).toBe(before)
  })

  it('plain resume still stops with OUTPUTS_MISSING in awaiting-repair when no repair output exists', async () => {
    const [, ...rest] = manifest().requests
    rest.forEach(writeStub)
    await resume()
    expect(await resume()).toMatchObject({ exitCode: 1, error: 'OUTPUTS_MISSING', state: 'awaiting-repair' })
  })
})

describe('resume: states and idempotency', () => {
  it('a rendered run is a no-op with exit 0 (twice), the page and run.json unchanged', async () => {
    manifest().requests.forEach(writeStub)
    await resume()
    const html = readFileSync(join(dir, 'report.html'), 'utf8')
    const run = readFileSync(join(dir, 'run.json'), 'utf8')
    for (const _ of [1, 2]) expect(await resume()).toMatchObject({ exitCode: 0, state: 'rendered', noop: true })
    expect(readFileSync(join(dir, 'report.html'), 'utf8')).toBe(html)
    expect(readFileSync(join(dir, 'run.json'), 'utf8')).toBe(run)
  })

  it('a judged run (stopped before render) renders', async () => {
    manifest().requests.forEach(writeStub)
    await resume()
    const run = runJson()
    writeFileSync(join(dir, 'run.json'), JSON.stringify({ ...run, state: 'judged', history: run.history.slice(0, -1), phases: run.phases.slice(0, -1) }))
    rmSync(join(dir, 'report.html'))
    expect(await resume()).toMatchObject({ exitCode: 0, state: 'rendered' })
    expect(existsSync(join(dir, 'report.html'))).toBe(true)
  })

  it('another state exits 1 with a clear message', async () => {
    writeFileSync(join(dir, 'run.json'), JSON.stringify({ ...runJson(), state: 'decided-by-rules' }))
    const out = await resume()
    expect(out).toMatchObject({ exitCode: 1, error: 'NOT_RESUMABLE', state: 'decided-by-rules' })
    expect(out.message).toMatch(/awaiting-judgment, awaiting-repair or judged/)
  })

  it('a folder without run.json is not a run; a missing --run is a usage error', async () => {
    expect(await resumeCommand(['--run', root], deps())).toMatchObject({ exitCode: 1, error: 'NOT_A_RUN' })
    expect(await resumeCommand([], deps())).toMatchObject({ exitCode: 1, error: 'USAGE', errors: ['--run is required'] })
  })

  it('an awaiting run without a manifest exits 1', async () => {
    rmSync(join(dir, 'judgment/manifest.json'))
    expect(await resume()).toMatchObject({ exitCode: 1, error: 'NO_MANIFEST' })
  })

  it('a held profile lock exits 2', async () => {
    const mutex = createProcessMutex(dirname(dir), 'automation-review-reporteditor', { lockAttempts: 1, retryMs: 1 })
    let release
    const held = mutex.run(() => new Promise((r) => { release = r }))
    await new Promise((r) => setTimeout(r, 50))
    const out = await resume()
    release()
    await held
    expect(out).toMatchObject({ exitCode: 2, error: 'LOCK_HELD' })
  })
})
