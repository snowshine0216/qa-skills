import { describe, it, expect, beforeEach, afterEach } from 'vitest'
import { existsSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, renameSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { slug } from '../../../../../lib/qa-review/index.mjs'
import { closeSynthPhase, prepareSynthPhase, resumeSynthPhase, storedSynthesis } from '../../lib/runstate/synthPhase.mjs'
import { newRun, transition } from '../../lib/runstate/state.mjs'
import { makeCase } from '../render/fixtures/synthetic.mjs'
import { ruleDecided } from '../render/fixtures/ruleDecided.mjs'

const AT = '2026-11-18T05:00:00Z'
const clock = () => new Date(AT)
let root
let runDir

const judgedRun = () => ['gathered', 'extracted', 'decided-by-rules', 'awaiting-judgment', 'judged']
  .reduce((run, s) => transition(run, s, AT).run, newRun({ runId: 'synth:2026-11-18', profile: 'synth', reviewDate: '2026-11-18', timeZone: 'UTC', at: AT }))

beforeEach(() => {
  root = realpathSync(mkdtempSync(join(tmpdir(), 'ar-synthphase-')))
  runDir = join(root, 'synth', '2026-11-18')
  const kase = ruleDecided(makeCase({ job: 'Env_WDIO', n: 3, tcId: 'TC2', title: 'Env', signature: 'bbbb2222' }))
  mkdirSync(join(runDir, 'cases'), { recursive: true })
  writeFileSync(join(runDir, 'cases', `${slug(kase.caseId)}.json`), JSON.stringify(kase))
  writeFileSync(join(root, 'agent.md'), '---\nname: automation-review-synth\nmodel: sonnet\n---\nbody\n')
})
afterEach(() => rmSync(root, { recursive: true, force: true }))

describe('synth phase', () => {
  it('judged → awaiting-synthesis: input + manifest written, versions.synth recorded in run.json', async () => {
    const out = await prepareSynthPhase({ runDir, clock, synthAgentPath: join(root, 'agent.md') }, judgedRun())
    expect(out.run.state).toBe('awaiting-synthesis')
    expect(out.spawnManifest).toBe(join(runDir, 'judgment/synth-manifest.json'))
    expect(out.run.synthesis).toMatchObject({ preparedAt: AT, decisions: 1, previousRunId: null, versions: { synth: expect.stringMatching(/^[0-9a-f]{8}$/) } })
    expect(out.run.versions).toEqual({ contract: 'qa-review/v1', synth: out.run.synthesis.versions.synth })
    expect(JSON.parse(readFileSync(join(runDir, 'judgment/in/_synth.json'), 'utf8')).decisions).toHaveLength(1)
  })

  it('awaiting-synthesis with no output → synthesized, unavailable, a run warning, the synth phase recorded', async () => {
    const waiting = (await prepareSynthPhase({ runDir, clock, synthAgentPath: join(root, 'agent.md') }, judgedRun())).run
    const out = await closeSynthPhase({ runDir, clock }, waiting)
    expect(out.run.state).toBe('synthesized')
    expect(out.report).toEqual({ status: 'unavailable', patternNotes: 0, error: 'output: missing (judgment/out/_synth.json)' })
    expect(out.run.phases).toEqual([{ name: 'synth', startedAt: AT, endedAt: AT }])
    expect(out.run.errors).toEqual(['synth: pattern notes unavailable (output: missing (judgment/out/_synth.json))'])
    expect(storedSynthesis(out.run)).toEqual({ status: 'unavailable', patternNotes: [], headline: null, error: 'output: missing (judgment/out/_synth.json)' })
  })

  it('a run without synthesis has no stored synthesis', () => {
    expect(storedSynthesis(judgedRun())).toBeUndefined()
  })
})

describe('resumeSynthPhase (the one synth repair round)', () => {
  const agent = () => join(root, 'agent.md')
  const prepared = async () => (await prepareSynthPhase({ runDir, clock, synthAgentPath: agent() }, judgedRun())).run
  const caseIdOf = () => JSON.parse(readFileSync(join(runDir, 'judgment/in/_synth.json'), 'utf8')).decisions[0].caseId
  const writeOut = (value) => {
    mkdirSync(join(runDir, 'judgment/out'), { recursive: true })
    writeFileSync(join(runDir, 'judgment/out/_synth.json'), typeof value === 'string' ? value : JSON.stringify(value))
  }
  const valid = () => ({ patternNotes: [{ letter: 'A', text: 'Env trouble.', caseIds: [caseIdOf()] }], headline: 'One pattern.' })
  const tooLong = () => ({ ...valid(), headline: 'x'.repeat(205) })
  const runJson = () => JSON.parse(readFileSync(join(runDir, 'run.json'), 'utf8'))
  const ctx = (extra = {}) => ({ runDir, clock, ...extra })
  let first
  beforeEach(async () => { first = await prepared() })

  it('a valid first output → closed ok, no repair', async () => {
    writeOut(valid())
    const out = await resumeSynthPhase(ctx(), first)
    expect(out.kind).toBe('closed')
    expect(out.run.state).toBe('synthesized')
    expect(out.report).toEqual({ status: 'ok', patternNotes: 1, error: null })
    expect(existsSync(join(runDir, 'judgment/repair'))).toBe(false)
  })

  it('an invalid first output → repair: manifest with every error, round saved to run.json, output moved aside', async () => {
    writeOut(tooLong())
    const out = await resumeSynthPhase(ctx(), first)
    expect(out.kind).toBe('repair')
    expect(out.run.state).toBe('awaiting-synthesis')
    expect(out.spawnManifest).toBe(join(runDir, 'judgment/repair/synth-manifest.json'))
    expect(out.resume).toContain(runDir)
    expect(out.report).toEqual({ manifest: out.spawnManifest, missing: false, errors: ['headline: 205 characters, max 200'] })
    expect(runJson().synthesis.repair).toEqual({ preparedAt: AT, manifest: 'judgment/repair/synth-manifest.json', missing: false, errors: 1 })
    const manifest = JSON.parse(readFileSync(out.spawnManifest, 'utf8'))
    expect(manifest.requests[0]).toMatchObject({ previous: 'judgment/repair/_synth.previous.json', errors: ['headline: 205 characters, max 200'] })
    expect(existsSync(join(runDir, 'judgment/out/_synth.json'))).toBe(false)
    expect(JSON.parse(readFileSync(join(runDir, 'judgment/repair/_synth.previous.json'), 'utf8')).headline).toHaveLength(205)
  })

  it('a missing first output → repair with no previous', async () => {
    const out = await resumeSynthPhase(ctx(), first)
    expect(out.kind).toBe('repair')
    expect(out.report).toEqual({ manifest: out.spawnManifest, missing: true, errors: ['output: missing (judgment/out/_synth.json)'] })
    expect(JSON.parse(readFileSync(out.spawnManifest, 'utf8')).requests[0].previous).toBeNull()
  })

  it('after the repair: a valid output → ok, the report says repaired', async () => {
    writeOut(tooLong())
    const waiting = (await resumeSynthPhase(ctx(), first)).run
    writeOut(valid())
    const out = await resumeSynthPhase(ctx(), waiting)
    expect(out.kind).toBe('closed')
    expect(out.report).toEqual({ status: 'ok', patternNotes: 1, error: null, repaired: true })
    expect(out.run.synthesis).toMatchObject({ status: 'ok', headline: 'One pattern.', repair: { missing: false } })
  })

  it('after the repair: still invalid → unavailable with the repaired output\'s error (no second repair)', async () => {
    writeOut(tooLong())
    const waiting = (await resumeSynthPhase(ctx(), first)).run
    writeOut({ ...valid(), headline: '' })
    const out = await resumeSynthPhase(ctx(), waiting)
    expect(out.kind).toBe('closed')
    expect(out.report).toEqual({ status: 'unavailable', patternNotes: 0, error: 'headline: must be a non-empty string', repaired: true })
  })

  it('after the repair: no output yet → outputs-missing, nothing changed', async () => {
    writeOut(tooLong())
    const waiting = (await resumeSynthPhase(ctx(), first)).run
    const before = readFileSync(join(runDir, 'run.json'), 'utf8')
    const out = await resumeSynthPhase(ctx(), waiting)
    expect(out.kind).toBe('outputs-missing')
    expect(out.manifest).toBe(join(runDir, 'judgment/repair/synth-manifest.json'))
    expect(out.message).toMatch(/resume --finalize/)
    expect(readFileSync(join(runDir, 'run.json'), 'utf8')).toBe(before)
  })

  it('after the repair with --finalize and no output → unavailable (missing)', async () => {
    writeOut(tooLong())
    const waiting = (await resumeSynthPhase(ctx(), first)).run
    const out = await resumeSynthPhase(ctx({ finalize: true }), waiting)
    expect(out.kind).toBe('closed')
    expect(out.report).toMatchObject({ status: 'unavailable', error: 'output: missing (judgment/out/_synth.json)', repaired: true })
  })

  it('--finalize before any repair → closed at once, no repair round', async () => {
    writeOut(tooLong())
    const out = await resumeSynthPhase(ctx({ finalize: true }), first)
    expect(out.kind).toBe('closed')
    expect(out.report).toEqual({ status: 'unavailable', patternNotes: 0, error: 'headline: 205 characters, max 200' })
    expect(existsSync(join(runDir, 'judgment/repair'))).toBe(false)
  })

  it('crash after run.json was saved but before the move: the next resume moves the old output aside and waits', async () => {
    writeOut(tooLong())
    const waiting = (await resumeSynthPhase(ctx(), first)).run
    renameSync(join(runDir, 'judgment/repair/_synth.previous.json'), join(runDir, 'judgment/out/_synth.json'))
    const out = await resumeSynthPhase(ctx(), waiting)
    expect(out.kind).toBe('outputs-missing')
    expect(existsSync(join(runDir, 'judgment/repair/_synth.previous.json'))).toBe(true)
    expect(existsSync(join(runDir, 'judgment/out/_synth.json'))).toBe(false)
  })

  it('a repair after a missing first output never moves the repaired output aside', async () => {
    const waiting = (await resumeSynthPhase(ctx(), first)).run
    writeOut(valid())
    const out = await resumeSynthPhase(ctx(), waiting)
    expect(out.report).toMatchObject({ status: 'ok', repaired: true })
  })
})
