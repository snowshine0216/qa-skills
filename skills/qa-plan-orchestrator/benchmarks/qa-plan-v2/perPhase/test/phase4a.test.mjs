import { describe, it, expect } from 'vitest'
import { mkdtempSync, mkdirSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { evaluate } from '../phase4a.mjs'

const __dirname = dirname(fileURLToPath(import.meta.url))
const FIXTURE_RUN_DIR = resolve(__dirname, '..', '..', 'fixtures', 'BCIN-7289')

function makeRunDirWithDraft(filename, body) {
  const tmpDir = mkdtempSync(join(tmpdir(), 'phase4a-'))
  mkdirSync(join(tmpDir, 'drafts'), { recursive: true })
  writeFileSync(join(tmpDir, 'drafts', filename), body, 'utf8')
  return tmpDir
}

describe('perPhase/phase4a — subcategory draft', () => {
  it('reports missing when no phase4a draft is in the fixture', async () => {
    const result = await evaluate({
      runDir: FIXTURE_RUN_DIR,
      featureId: 'BCIN-7289',
      task: { feature_id: 'BCIN-7289' },
      run: {},
    })
    expect(result.missing).toBe(true)
    expect(result.validators[0].name).toBe('phase4a_draft_present')
    expect(result.validators[0].ok).toBe(false)
  })

  it('passes for a clean synthetic phase4a draft', async () => {
    const draft = `My Feature
- EndToEnd
    - Happy Path
        * <P1> Open the editor and create a report
            - Click File > New Report
                - The new editor opens
        * <P1> Save the report
            - Click Save
                - Save dialog appears

| Journey | Trigger | Outcome |
|---------|---------|---------|
| J1 | Open editor | Editor opens |
`
    const runDir = makeRunDirWithDraft('qa_plan_phase4a_r1.md', draft)
    const result = await evaluate({ runDir, featureId: 'X-1', task: { feature_classification: 'user_facing' }, run: {} })

    expect(result.missing).toBe(false)
    expect(result.validators.find((v) => v.name === 'has_scenarios').ok).toBe(true)
    expect(result.validators.find((v) => v.name === 'no_banned_vague_phrases').ok).toBe(true)
    expect(result.validators.find((v) => v.name === 'journey_table_present_when_user_facing').ok).toBe(true)
    expect(result.quantitative.scenario_count).toBe(2)
  })

  it('flags banned vague phrases', async () => {
    const draft = `Feature
- EndToEnd
    - Stuff
        * <P1> Verify expected behavior of the editor
            - Open editor
                - Editor works correctly
`
    const runDir = makeRunDirWithDraft('qa_plan_phase4a_r1.md', draft)
    const result = await evaluate({ runDir, featureId: 'X-2', task: { feature_classification: 'non_user_facing' }, run: {} })

    expect(result.validators.find((v) => v.name === 'no_banned_vague_phrases').ok).toBe(false)
    expect(result.quantitative.banned_phrase_hits).toBeGreaterThan(0)
  })

  it('does not require journey table for non_user_facing', async () => {
    const draft = `Feature
- Core Functional Flows
    - SDK
        * <P1> Call API X with input Y
            - Invoke API X
                - Response 200 with body Z
`
    const runDir = makeRunDirWithDraft('qa_plan_phase4a_r1.md', draft)
    const result = await evaluate({ runDir, featureId: 'X-3', task: { feature_classification: 'non_user_facing' }, run: {} })

    expect(result.validators.find((v) => v.name === 'journey_table_present_when_user_facing').ok).toBe(true)
  })
})
