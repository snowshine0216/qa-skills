import { describe, it, expect, beforeEach, afterEach } from 'vitest'
import { existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, realpathSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { validateCase, validateDecision, validateRunSummary } from '../../../../../lib/qa-review/index.mjs'
import { createProcessMutex } from '../../../../../lib/processMutex.mjs'
import { resumeCommand } from '../../lib/cli/resumeCommand.mjs'
import { runCommand } from '../../lib/cli/runCommand.mjs'
import { stubOutput, stubSynthOutput } from '../../lib/judgment/materialize.mjs'
import { countPlaceholders } from '../../lib/render/selfCheck.mjs'
import { fakeJenkins, pipelineDeps, runDirOf } from './pipelineFixture.mjs'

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
const synthManifest = () => readJson(join(dir, 'judgment/synth-manifest.json'))
const writeSynth = (value) => writeOut(synthManifest().requests[0], value)
const finishSynthesis = async () => {
  writeSynth(stubSynthOutput(readJson(join(dir, 'judgment/in/_synth.json'))))
  return resume()
}
const toHandedOff = async () => {
  manifest().requests.forEach(writeStub)
  expect((await resume()).state).toBe('awaiting-synthesis')
  const out = await finishSynthesis()
  expect(out.state).toBe('handed-off')
  return out
}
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
  it('guards, assembles, records judged with the judge phase, then stops for synthesis → exit 0 awaiting-synthesis', async () => {
    manifest().requests.forEach(writeStub)
    const out = await resume()
    expect(out).toMatchObject({ exitCode: 0, command: 'resume', state: 'awaiting-synthesis', runDir: dir,
      spawnManifest: join(dir, 'judgment/synth-manifest.json'), resume: `bash skills/automation-review/scripts/run.sh resume --run ${dir}` })
    expect(out.judgment).toMatchObject({ requests: manifest().requests.length, valid: manifest().requests.length, invalid: 0, repaired: 0 })
    const run = runJson()
    expect(run.history.map((h) => h.state).slice(-3)).toEqual(['awaiting-judgment', 'judged', 'awaiting-synthesis'])
    expect(run.phases.map((p) => p.name)).toEqual(['gather', 'extract', 'rules', 'judge'])
    expect(run.phases.find((p) => p.name === 'judge').startedAt).toBe(run.judgment.preparedAt)
    expect(existsSync(join(dir, 'report.html'))).toBe(false)
    const all = cases()
    expect(all.every((c) => c.decision !== null && validateCase(c).ok && validateDecision(c.decision).ok)).toBe(true)
    const judged = all.filter((c) => /^(llm|guardrail):/.test(c.decision.decidedBy))
    expect(judged.length).toBe(readJson(join(dir, 'rules.json')).pending.length)
    expect(judged.every((c) => c.decision.versions.judge && c.decision.versions.model === 'sonnet' && c.decision.versions.synth === null)).toBe(true)
    await finishSynthesis()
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
    expect(done).toMatchObject({ exitCode: 0, state: 'awaiting-synthesis', judgment: { repaired: 1, invalid: 0 } })
    expect(runJson().history.map((h) => h.state).slice(-4)).toEqual(['awaiting-judgment', 'awaiting-repair', 'judged', 'awaiting-synthesis'])
    expect(casesOf(first).every((c) => /^(llm|guardrail):/.test(c.decision.decidedBy) && c.decision.decidedBy !== 'guardrail:G4')).toBe(true)
  })

  it('still invalid after the repair round → every case of that group is G4 NOT ASSESSED with the first error', async () => {
    const [first, ...rest] = manifest().requests
    rest.forEach(writeStub)
    writeOut(first, 'not json at all')
    expect((await resume()).state).toBe('awaiting-repair')
    writeOut(first, { cluster: 'wrong', results: [] })
    const out = await resume()
    expect(out).toMatchObject({ exitCode: 0, state: 'awaiting-synthesis', judgment: { invalid: 1, repaired: 1 } })
    const g4 = casesOf(first)
    expect(g4.length).toBeGreaterThan(0)
    expect(g4.every((c) => c.decision.class === 'NOT ASSESSED' && c.decision.decidedBy === 'guardrail:G4')).toBe(true)
    expect(g4[0].prose.notes).toMatch(/^judge output invalid: results: no result for /)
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

  it('in awaiting-repair with no repair output: G4 "repair output missing" for that group, then judged → synthesis closed (no dispatch) → rendered', async () => {
    const [first, ...rest] = manifest().requests
    rest.forEach(writeStub)
    await resume()
    expect(runJson().state).toBe('awaiting-repair')
    const out = await finalize()
    expect(out).toMatchObject({ exitCode: 0, state: 'handed-off', judgment: { invalid: 1, repaired: 1, finalized: true } })
    expect(out.spawnManifest).toBeUndefined()
    expect(runJson().history.map((h) => h.state).slice(-6)).toEqual(['awaiting-repair', 'judged', 'awaiting-synthesis', 'synthesized', 'rendered', 'handed-off'])
    expect(readFileSync(join(dir, 'report.html'), 'utf8')).toContain(`Pattern notes unavailable (synthesis output invalid: output: missing (judgment/out/_synth.json))`)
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
    expect(out).toMatchObject({ exitCode: 0, state: 'handed-off' })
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
  it('a handed-off run is a no-op with exit 0 (twice), the page and run.json unchanged', async () => {
    await toHandedOff()
    const html = readFileSync(join(dir, 'report.html'), 'utf8')
    const run = readFileSync(join(dir, 'run.json'), 'utf8')
    for (const _ of [1, 2]) expect(await resume()).toMatchObject({ exitCode: 0, state: 'handed-off', noop: true })
    expect(readFileSync(join(dir, 'report.html'), 'utf8')).toBe(html)
    expect(readFileSync(join(dir, 'run.json'), 'utf8')).toBe(run)
  })

  it('a judged run (stopped before synthesis) writes the synth manifest and stops at awaiting-synthesis', async () => {
    manifest().requests.forEach(writeStub)
    await resume()
    const run = runJson()
    rmSync(join(dir, 'judgment/synth-manifest.json'))
    writeFileSync(join(dir, 'run.json'), JSON.stringify({ ...run, state: 'judged', history: run.history.slice(0, -1) }))
    expect(await resume()).toMatchObject({ exitCode: 0, state: 'awaiting-synthesis', spawnManifest: join(dir, 'judgment/synth-manifest.json') })
    expect(existsSync(join(dir, 'judgment/synth-manifest.json'))).toBe(true)
  })

  it('a synthesized run (stopped before render) renders with its notes', async () => {
    await toHandedOff()
    const run = runJson()
    writeFileSync(join(dir, 'run.json'), JSON.stringify({ ...run, state: 'synthesized', history: run.history.slice(0, -2), phases: run.phases.slice(0, -2) }))
    rmSync(join(dir, 'report.html'))
    expect(await resume()).toMatchObject({ exitCode: 0, state: 'handed-off' })
    expect(readFileSync(join(dir, 'report.html'), 'utf8')).toContain('<p><b>Pattern notes.</b> A) Materialized test stub')
  })

  it('a rendered run (stopped before the handoff) writes handoff/ and reaches handed-off; the publish is not repeated (T15)', async () => {
    await toHandedOff()
    const run = runJson()
    writeFileSync(join(dir, 'run.json'), JSON.stringify({ ...run, state: 'rendered', history: run.history.slice(0, -1), phases: run.phases.slice(0, -1), handoff: undefined }))
    rmSync(join(dir, 'handoff'), { recursive: true })
    const out = await resume()
    expect(out).toMatchObject({ exitCode: 0, state: 'handed-off', handoff: { queue: join(dir, 'handoff', 'QUEUE.md') } })
    expect(out.publish).toBeUndefined()
    expect(existsSync(join(dir, 'handoff', 'QUEUE.md'))).toBe(true)
    expect(runJson().phases.map((p) => p.name).at(-1)).toBe('handoff')
    expect(runJson().publish).toEqual(run.publish)
  })

  it('an invalid approvals registry stops the handoff with exit 1; the run stays rendered and handoff/ is not written (T15)', async () => {
    mkdirSync(join(root, 'output', 'automation-review', 'registry'), { recursive: true })
    writeFileSync(join(root, 'output', 'automation-review', 'registry', 'approvals.jsonl'), 'not json\n')
    manifest().requests.forEach(writeStub)
    await resume()
    const out = await finishSynthesis()
    expect(out).toMatchObject({ exitCode: 1, error: 'INVALID_APPROVALS', state: 'rendered' })
    expect(runJson().state).toBe('rendered')
    expect(existsSync(join(dir, 'handoff'))).toBe(false)
  })

  it('another state exits 1 with a clear message', async () => {
    writeFileSync(join(dir, 'run.json'), JSON.stringify({ ...runJson(), state: 'created' }))
    const out = await resume()
    expect(out).toMatchObject({ exitCode: 1, error: 'NOT_RESUMABLE', state: 'created' })
    expect(out.message).toMatch(/gathered, extracted, decided-by-rules, awaiting-judgment, awaiting-repair, judged, awaiting-synthesis, synthesized, rendered/)
    expect(out.message).toMatch(/start a new run/)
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

describe('resume: synthesis (L5)', () => {
  beforeEach(async () => {
    manifest().requests.forEach(writeStub)
    expect((await resume()).state).toBe('awaiting-synthesis')
  })

  it('writes ONE synth request and a public frozen input listing every final decision', () => {
    const m = synthManifest()
    expect(m).toMatchObject({ kind: 'SynthManifest', stage: 'synth', runDir: dir })
    expect(m.requests).toHaveLength(1)
    expect(m.requests[0].dispatch).toMatchObject({ agentName: 'automation-review-synth', args: { label: 'synth', output_file: join(dir, 'judgment/out/_synth.json') } })
    const input = readJson(join(dir, 'judgment/in/_synth.json'))
    expect(input.decisions.map((d) => d.caseId).toSorted()).toEqual(cases().filter((c) => c.decision).map((c) => c.caseId).toSorted())
    expect(input.previous).toBeNull()
    const judged = input.decisions.filter((d) => /^llm:/.test(d.decidedBy))
    expect(judged.length).toBeGreaterThan(0)
    expect(judged.every((d) => d.group === d.decidedBy.slice('llm:'.length))).toBe(true)
    expect(JSON.stringify(input)).not.toMatch(/"password"|"secret": ?true/)
    const run = runJson()
    expect(run.synthesis).toMatchObject({ manifest: 'judgment/synth-manifest.json', input: 'judgment/in/_synth.json', decisions: input.decisions.length, versions: { synth: expect.stringMatching(/^[0-9a-f]{8}$/) } })
    expect(run.versions.synth).toBe(run.synthesis.versions.synth)
    expect(input.versions.synth).toBe(run.synthesis.versions.synth)
  })

  it('a valid output → synthesized → rendered with the notes, .pat on referenced cards and the headline in the meta line', async () => {
    const input = readJson(join(dir, 'judgment/in/_synth.json'))
    const [a, b] = input.decisions
    writeSynth({ patternNotes: [{ letter: 'A', text: 'First pattern & co.', caseIds: [a.caseId] }, { letter: 'B', text: 'Second pattern.', caseIds: [b.caseId] }], headline: 'Two patterns today.' })
    const out = await resume()
    expect(out).toMatchObject({ exitCode: 0, state: 'handed-off', synthesis: { status: 'ok', patternNotes: 2 } })
    const run = runJson()
    expect(run.history.map((h) => h.state).slice(-5)).toEqual(['judged', 'awaiting-synthesis', 'synthesized', 'rendered', 'handed-off'])
    expect(run.phases.map((p) => p.name)).toEqual(['gather', 'extract', 'rules', 'judge', 'synth', 'render', 'handoff'])
    expect(run.phases.find((p) => p.name === 'synth').startedAt).toBe(run.synthesis.preparedAt)
    expect(run.synthesis).toMatchObject({ status: 'ok', headline: 'Two patterns today.', error: null })
    const html = readFileSync(join(dir, 'report.html'), 'utf8')
    expect(html).toContain('<p><b>Pattern notes.</b> A) First pattern &amp; co.\nB) Second pattern.</p>')
    expect(html).toContain('<div class="pat">A) First pattern &amp; co.</div>')
    expect(html).toContain('<div class="pat">B) Second pattern.</div>')
    expect(html).toMatch(/<p class="muted">[^\n]* · Two patterns today\.<\/p>/)
    expect(countPlaceholders(html)).toBe(0)
    const summary = readJson(join(dir, 'review-summary.json'))
    expect(summary.patternNotes).toHaveLength(2)
    expect(summary.phases.map((p) => p.name)).toContain('synth')
    expect(validateRunSummary(summary).errors).toEqual([])
  })

  it.each([
    ['not JSON', 'oops {', /^output: not valid JSON/],
    ['letters out of order', { patternNotes: [{ letter: 'B', text: 't', caseIds: [] }], headline: 'h' }, 'patternNotes[0].letter: must be "A"'],
    ['a placeholder', { patternNotes: [], headline: 'Fix {{this}}' }, 'headline: contains a placeholder "{ {this} }"'],
  ])('an output %s → one repair round, still invalid → rendered with the fallback line', async (_, value, error) => {
    writeSynth(value)
    const first = await resume()
    expect(first).toMatchObject({ exitCode: 0, state: 'awaiting-synthesis', spawnManifest: join(dir, 'judgment/repair/synth-manifest.json'), synthesis: { repair: { missing: false } } })
    expect(first.resume).toContain(dir)
    expect(readJson(first.spawnManifest).requests[0].errors[0]).toEqual(typeof error === 'string' ? error : expect.stringMatching(error))
    writeSynth(value)
    const out = await resume()
    expect(out).toMatchObject({ exitCode: 0, state: 'handed-off', synthesis: { status: 'unavailable', repaired: true } })
    expect(out.spawnManifest).toBeUndefined()
    const run = runJson()
    expect(run.synthesis.status).toBe('unavailable')
    expect(run.synthesis.error).toEqual(typeof error === 'string' ? error : expect.stringMatching(error))
    const html = readFileSync(join(dir, 'report.html'), 'utf8')
    expect(html).toContain('<p><b>Pattern notes.</b> Pattern notes unavailable (synthesis output invalid: ')
    expect(html).not.toMatch(/class="pat">[A-Z]\) /)
    expect(html).not.toContain('{{')
    expect(readJson(join(dir, 'review-summary.json')).patternNotes).toEqual([])
  })

  it('a too-long headline (run -17) → repair round → a valid repaired output renders the notes', async () => {
    const input = readJson(join(dir, 'judgment/in/_synth.json'))
    const notes = [{ letter: 'A', text: 'One pattern.', caseIds: [input.decisions[0].caseId] }]
    writeSynth({ patternNotes: notes, headline: 'x'.repeat(205) })
    const first = await resume()
    expect(readJson(first.spawnManifest).requests[0].errors).toEqual(['headline: 205 characters, max 200'])
    expect(existsSync(join(dir, 'judgment/repair/_synth.previous.json'))).toBe(true)
    writeSynth({ patternNotes: notes, headline: 'One pattern today.' })
    const out = await resume()
    expect(out).toMatchObject({ exitCode: 0, state: 'handed-off', synthesis: { status: 'ok', patternNotes: 1, repaired: true } })
    expect(readFileSync(join(dir, 'report.html'), 'utf8')).toContain('<div class="pat">A) One pattern.</div>')
  })

  it('a missing output (dispatched, nothing written) → repair round; still missing → exit 1 OUTPUTS_MISSING; --finalize → fallback', async () => {
    const first = await resume()
    expect(first).toMatchObject({ exitCode: 0, state: 'awaiting-synthesis', synthesis: { repair: { missing: true } } })
    const waiting = await resume()
    expect(waiting).toMatchObject({ exitCode: 1, error: 'OUTPUTS_MISSING', state: 'awaiting-synthesis', manifest: join(dir, 'judgment/repair/synth-manifest.json') })
    const out = await resumeCommand(['--run', dir, '--finalize'], deps())
    expect(out).toMatchObject({ exitCode: 0, state: 'handed-off', synthesis: { status: 'unavailable', error: 'output: missing (judgment/out/_synth.json)', repaired: true } })
  })

  it('--finalize in awaiting-synthesis → the same fallback', async () => {
    const out = await resumeCommand(['--run', dir, '--finalize'], deps())
    expect(out).toMatchObject({ exitCode: 0, state: 'handed-off', synthesis: { status: 'unavailable' } })
    expect(readFileSync(join(dir, 'report.html'), 'utf8')).toContain('Pattern notes unavailable (synthesis output invalid: output: missing (judgment/out/_synth.json))')
  })

  it('a second run reads the first run\'s pattern notes as previous', async () => {
    await finishSynthesis()
    const notes = readJson(join(dir, 'review-summary.json')).patternNotes
    expect(notes.length).toBeGreaterThan(0)
    const next = await runCommand(['--profile', 'reporteditor'], { ...deps(), makeJenkinsIo: () => fakeJenkins({ round: 2 }) })
    expect(next.state).toBe('awaiting-judgment')
    const dir2 = next.runDir
    readJson(join(dir2, 'judgment/manifest.json')).requests.forEach((r) => {
      mkdirSync(dirname(join(dir2, r.output)), { recursive: true })
      writeFileSync(join(dir2, r.output), JSON.stringify(stubOutput(readJson(join(dir2, r.input)))))
    })
    expect((await resumeCommand(['--run', dir2], deps())).state).toBe('awaiting-synthesis')
    expect(readJson(join(dir2, 'judgment/in/_synth.json')).previous).toEqual({ runId: 'reporteditor:2026-11-18', patternNotes: notes })
  })
})

describe('resume: publish copy (profile publish.copy: true)', () => {
  const pubDir = () => join(root, 'publish')
  const pubPath = () => join(pubDir(), 'areview-reporteditor-2026-11-18.html')

  it('after the render: copies report.html, verifies the sha256, records publish in run.json and the JSON line', async () => {
    const out = await toHandedOff()
    const sha = readFileSync(join(dir, 'report.sha256'), 'utf8').split(/\s+/)[0]
    expect(out.publish).toEqual({ path: pubPath(), sha256: sha, action: 'written' })
    expect(readFileSync(pubPath(), 'utf8')).toBe(readFileSync(join(dir, 'report.html'), 'utf8'))
    expect(runJson().publish).toEqual({ path: pubPath(), sha256: sha, action: 'written' })
  })

  it('a checksum mismatch → exit 2 with a clear error, the run stays rendered, publish recorded as failed', async () => {
    await toHandedOff()
    rmSync(pubDir(), { recursive: true })
    writeFileSync(join(dir, 'report.sha256'), `${'0'.repeat(64)}  report.html\n`)
    const run = runJson()
    writeFileSync(join(dir, 'run.json'), JSON.stringify({ ...run, state: 'synthesized', history: run.history.slice(0, -2), phases: run.phases.slice(0, -2) }))
    const out = await resume()
    expect(out).toMatchObject({ exitCode: 2, error: 'PUBLISH_FAILED', state: 'rendered', publish: { path: pubPath(), action: 'failed' } })
    expect(out.message).toMatch(/sha256 mismatch/)
    expect(runJson()).toMatchObject({ state: 'rendered', publish: { action: 'failed', expected: '0'.repeat(64) } })
    expect(runJson().errors.some((e) => /^publish: sha256 mismatch/.test(e))).toBe(true)
    expect(existsSync(join(dir, 'handoff', 'QUEUE.md'))).toBe(true) // from the first, successful pass
  })

  it('resume after a failed publish retries the copy, then hands off (T15)', async () => {
    await toHandedOff()
    const good = readFileSync(join(dir, 'report.sha256'), 'utf8')
    writeFileSync(join(dir, 'report.sha256'), `${'0'.repeat(64)}  report.html\n`)
    const run = runJson()
    writeFileSync(join(dir, 'run.json'), JSON.stringify({ ...run, state: 'synthesized', history: run.history.slice(0, -2), phases: run.phases.slice(0, -2) }))
    rmSync(pubDir(), { recursive: true })
    expect(await resume()).toMatchObject({ exitCode: 2, state: 'rendered' })
    writeFileSync(join(dir, 'report.sha256'), good)
    const out = await resume()
    expect(out).toMatchObject({ exitCode: 0, state: 'handed-off', publish: { action: expect.stringMatching(/^(written|unchanged)$/) } })
    expect(runJson().publish.action).not.toBe('failed')
  })
})
