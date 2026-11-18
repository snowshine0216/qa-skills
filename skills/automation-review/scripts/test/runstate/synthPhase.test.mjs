import { describe, it, expect, beforeEach, afterEach } from 'vitest'
import { mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { slug } from '../../../../../lib/qa-review/index.mjs'
import { closeSynthPhase, prepareSynthPhase, storedSynthesis } from '../../lib/runstate/synthPhase.mjs'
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
