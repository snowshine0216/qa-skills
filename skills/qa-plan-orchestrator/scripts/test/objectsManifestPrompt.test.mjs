// Mirrored leaf test for scripts/lib/objectsManifestPrompt.mjs.
//
// BCIN-8194 backtest fix 4. The qa-dep-classifier's `scenarios[]` refs are the
// join key into the execution contract:
// executionCampaignGrouping.mjs:52 resolves a scenario's fixture with
//   fixtureByScenario.get(scenario.title) ?? fixtureByScenario.get(scenario.id)
// — the TITLE first. The prompt said "lists the consuming `scenarios` by id",
// the classifier had no id registry to draw on, so it invented `scenario-01..81`.
// Nothing resolved: 9 P0/P1 campaigns came back fixture_binding: "unbound" and
// refused promotion. Two adjacent facts have to be in the prompt too, because
// they are why 29 scenarios stayed unbound even after the ids were remapped by
// hand:
//   * of those 29, ZERO named a fixture in their own text — they inherit one
//     through a `From Common Setup CS-N` reference;
//   * every scenario now needs one explicit typed dependency disposition so
//     environment prerequisites bind without being reclassified as objects.
import { describe, it, expect } from 'vitest'
import { buildDepClassifierPrompt } from '../lib/objectsManifestPrompt.mjs'

const prompt = buildDepClassifierPrompt({
  planPath: '/run/qa_plan_final.md',
  outputPath: '/run/.staging/objects-to-create/classifier-output.json',
  featureId: 'BCIN-8194',
})

describe('buildDepClassifierPrompt — scenarios[] is keyed by scenario TITLE (BCIN-8194)', () => {
  it('names the title as the join key and no longer says "by id"', () => {
    expect(prompt).toMatch(/`scenarios` by their exact scenario TITLE/i)
    expect(prompt).toMatch(/the title IS the join key/i)
    expect(prompt).not.toMatch(/lists the consuming `scenarios` by id/)
  })

  it('forbids inventing scenario ids, naming the shape that failed', () => {
    expect(prompt).toMatch(/scenario-01|scenario-NN/)
    expect(prompt).toMatch(/never invent|do not invent|NEVER invent/i)
  })

  it('says the title must be copied verbatim from the plan', () => {
    expect(prompt).toMatch(/verbatim|exactly as (?:it|they) appears?/i)
  })
})

describe('buildDepClassifierPrompt — Common Setup inheritance (BCIN-8194)', () => {
  it('tells the classifier to follow a `From Common Setup CS-N` reference to the fixture', () => {
    expect(prompt).toContain('From Common Setup')
    expect(prompt).toMatch(/CS-\d|CS-N/)
  })

  it('says a scenario that names no fixture of its own is still a consumer through its Common Setup', () => {
    expect(prompt).toMatch(/inherit/i)
  })
})

describe('buildDepClassifierPrompt — typed scenario dependencies (BCIN-8194)', () => {
  it('directs a retry to the persisted dependency-validation feedback', () => {
    expect(prompt).toContain('/run/.staging/objects-to-create/classifier-validation-feedback.md')
    expect(prompt).toMatch(/if (?:the file )?exists.*read/i)
  })

  it('requires one scenario_dependencies disposition per exact scenario title', () => {
    expect(prompt).toContain('scenario_dependencies')
    expect(prompt).toMatch(/exactly one.*scenario/i)
    expect(prompt).toMatch(/bound.*none_required.*unbound/i)
  })

  it('says environment prerequisites bind through typed references', () => {
    expect(prompt).toContain('environment_prerequisites')
    expect(prompt).toContain('strategy_objects')
    expect(prompt).toMatch(/typed prerequisite/i)
  })

  it('still forbids putting accounts/environments/builds in strategy_objects', () => {
    // The new warning must not be read as licence to reclassify a real
    // account/environment/build row into strategy_objects to force a binding.
    expect(prompt).toMatch(/NEVER in `strategy_objects`/)
  })
})
