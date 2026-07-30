// M2: buildScenarioPrompt used a destructuring default (`generation = 1`), which fires
// only on `undefined`, while buildScenarioManifest uses `?? 1`, which also catches `null`.
// At `generation: null` the two diverged: the prompt taught the executor to stamp ids like
// `<id>:local:null:1` while the manifest it was dispatched under recorded generation 1 —
// so the ids an executor minted did not name the attempt container its results landed in.
// Unreachable from runStage today (generationFor always returns a positive integer), but
// the comment on buildScenarioManifest claimed a SINGLE defaulting site, which was false.
import { describe, it, expect } from 'vitest'
import { buildScenarioPrompt, buildScenarioManifest } from '../lib/scenario-execution/scenarioRunner.mjs'

const scenario = { id: 'sc-1', title: 'T', priority: 'P1', steps: [{ action: 'a' }] }
const opts = (over) => ({ strategyTestRunDir: '/tmp/st', sessionName: 'qa-st', ...over })

const generationInPrompt = (prompt) => prompt.match(/"finding_id": "sc-1:local:([^:]*):1"/)?.[1]
const generationInManifest = (m) => m.requests[0].generation

describe('generation defaulting parity between prompt and manifest', () => {
  for (const [label, value] of [['undefined', undefined], ['null', null]]) {
    it(`agrees at generation: ${label}`, () => {
      const prompt = buildScenarioPrompt(scenario, {}, '', true, '', opts({ generation: value }))
      const manifest = buildScenarioManifest('/tmp/run', scenario, prompt, { generation: value })
      expect(generationInPrompt(prompt)).toBe('1')
      expect(generationInManifest(manifest)).toBe(1)
      expect(generationInPrompt(prompt)).toBe(String(generationInManifest(manifest)))
    })
  }

  it('passes an explicit generation through both, unchanged', () => {
    const prompt = buildScenarioPrompt(scenario, {}, '', true, '', opts({ generation: 4 }))
    const manifest = buildScenarioManifest('/tmp/run', scenario, prompt, { generation: 4 })
    expect(generationInPrompt(prompt)).toBe('4')
    expect(generationInManifest(manifest)).toBe(4)
  })

  it('teaches the stale-correction id with the same generation as the capture id', () => {
    const prompt = buildScenarioPrompt(scenario, {}, '', true, '', opts({ generation: null }))
    expect(prompt).toContain('"supersedes_finding_id": "sc-1:local:1:<the earlier number you are invalidating>"')
  })
})
