// Repair-round crash safety and partial repair outputs (resumePhase.mjs), driven through
// run / resume over the self-test fixtures. The crash is either a failing repair-manifest write
// or the `afterStateSaved` seam throwing right after run.json is saved in awaiting-repair.
import { describe, it, expect, beforeEach, afterEach } from 'vitest'
import { existsSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { resumeCommand } from '../../lib/cli/resumeCommand.mjs'
import { runCommand } from '../../lib/cli/runCommand.mjs'
import { stubOutput } from '../../lib/judgment/materialize.mjs'
import { pipelineDeps, runDirOf } from '../cli/pipelineFixture.mjs'

let root
let dir
const readJson = (path) => JSON.parse(readFileSync(path, 'utf8'))
const resume = (extra = {}) => resumeCommand(['--run', dir], { ...pipelineDeps(root), ...extra })
const manifest = () => readJson(join(dir, 'judgment/manifest.json'))
const repairManifest = () => readJson(join(dir, 'judgment/repair/manifest.json'))
const writeOut = (request, value) => {
  mkdirSync(dirname(join(dir, request.output)), { recursive: true })
  writeFileSync(join(dir, request.output), JSON.stringify(value))
}
const writeStub = (request) => writeOut(request, stubOutput(readJson(join(dir, request.input))))
const slugOf = (request) => request.output.slice('judgment/out/'.length, -'.json'.length)

class SimulatedCrash extends Error {}
const crashAt = (state) => {
  let crashed = false
  return (run) => {
    if (crashed || run.state !== state) return
    crashed = true
    throw new SimulatedCrash(`simulated crash after ${state} was saved`)
  }
}

beforeEach(async () => {
  root = realpathSync(mkdtempSync(join(tmpdir(), 'ar-resume-phase-')))
  expect((await runCommand(['--profile', 'reporteditor'], pipelineDeps(root))).state).toBe('awaiting-judgment')
  dir = runDirOf(root)
})
afterEach(() => rmSync(root, { recursive: true, force: true }))

describe('repair round crash safety', () => {
  it('a failure writing the repair manifest moves nothing aside: the next resume still names the real errors', async () => {
    const [first, ...rest] = manifest().requests
    rest.forEach(writeStub)
    writeOut(first, { cluster: first.cluster, results: [] })
    mkdirSync(join(dir, 'judgment/repair/manifest.json'), { recursive: true })
    await expect(resume()).rejects.toThrow()
    expect(existsSync(join(dir, first.output))).toBe(true)
    rmSync(join(dir, 'judgment/repair/manifest.json'), { recursive: true })
    expect(await resume()).toMatchObject({ exitCode: 0, state: 'awaiting-repair' })
    expect(repairManifest().requests[0].errors[0]).toMatch(/^results: no result for /)
  })

  it('a crash right after run.json is saved in awaiting-repair: resume finishes moving the output aside and waits for the repair output', async () => {
    const [first, ...rest] = manifest().requests
    rest.forEach(writeStub)
    writeOut(first, { cluster: first.cluster, results: [] })
    await expect(resume({ afterStateSaved: crashAt('awaiting-repair') })).rejects.toThrow(SimulatedCrash)
    expect(readJson(join(dir, 'run.json')).state).toBe('awaiting-repair')
    expect(repairManifest().requests[0].errors[0]).toMatch(/^results: no result for /)
    expect(await resume()).toMatchObject({ exitCode: 1, error: 'OUTPUTS_MISSING', state: 'awaiting-repair' })
    expect(readJson(join(dir, `judgment/repair/${slugOf(first)}.previous.json`))).toEqual({ cluster: first.cluster, results: [] })
    writeStub(first)
    expect(await resume()).toMatchObject({ exitCode: 0, state: 'awaiting-synthesis', judgment: { invalid: 0, repaired: 1 } })
  })
})

describe('partial repair outputs', () => {
  const twoFailing = async () => {
    const [first, second, ...rest] = manifest().requests
    rest.forEach(writeStub)
    expect(await resume()).toMatchObject({ state: 'awaiting-repair', repair: { requests: 2 } })
    writeStub(first)
    return { first, second }
  }

  it('plain resume stops with OUTPUTS_MISSING until every repair output is present', async () => {
    await twoFailing()
    const out = await resume()
    expect(out).toMatchObject({ exitCode: 1, error: 'OUTPUTS_MISSING', state: 'awaiting-repair', requests: 2, missing: 1 })
    expect(out.message).toMatch(/1 of the 2 repair outputs/)
    expect(readJson(join(dir, 'run.json')).state).toBe('awaiting-repair')
  })

  it('--finalize turns only the missing repair output into G4', async () => {
    await twoFailing()
    const out = await resumeCommand(['--run', dir, '--finalize'], pipelineDeps(root))
    expect(out).toMatchObject({ exitCode: 0, state: 'handed-off', judgment: { invalid: 1, repaired: 2, finalized: true } })
  })
})
