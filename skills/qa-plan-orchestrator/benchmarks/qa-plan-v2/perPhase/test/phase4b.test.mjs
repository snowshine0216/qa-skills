import { describe, it, expect } from 'vitest'
import { mkdtempSync, mkdirSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { evaluate } from '../phase4b.mjs'

const __dirname = dirname(fileURLToPath(import.meta.url))
const FIXTURE_RUN_DIR = resolve(__dirname, '..', '..', 'fixtures', 'BCIN-7289')

function makeRunDir(filename, body) {
  const tmp = mkdtempSync(join(tmpdir(), 'phase4b-'))
  mkdirSync(join(tmp, 'drafts'), { recursive: true })
  writeFileSync(join(tmp, 'drafts', filename), body, 'utf8')
  return tmp
}

describe('perPhase/phase4b — top-category draft', () => {
  it('reports missing on the BCIN-7289 fixture', async () => {
    const result = await evaluate({
      runDir: FIXTURE_RUN_DIR,
      featureId: 'BCIN-7289',
      task: { feature_classification: 'user_facing' },
      run: {},
    })
    expect(result.missing).toBe(true)
  })

  it('passes when all top layers are within the allowed taxonomy', async () => {
    const draft = `Feature
- EndToEnd
    - Happy
        * <P1> One
            - act
                - assert
- Core Functional Flows
    - Sub
        * <P1> Two
            - act
                - assert
- Performance / Resilience
    - Sub
        * <P2> Three
            - act
                - assert
`
    const runDir = makeRunDir('qa_plan_phase4b_r1.md', draft)
    const result = await evaluate({ runDir, featureId: 'X-1', task: { feature_classification: 'user_facing' }, run: {} })

    expect(result.validators.find((v) => v.name === 'top_layers_within_allowed_taxonomy').ok).toBe(true)
    expect(result.validators.find((v) => v.name === 'endtoend_layer_present_when_user_facing').ok).toBe(true)
    expect(result.quantitative.top_layer_count).toBe(3)
    expect(result.quantitative.scenarios_total).toBe(3)
  })

  it('flags disallowed top layers', async () => {
    const draft = `Feature
- EndToEnd
    - Sub
        * <P1> One
            - act
                - assert
- Made Up Layer
    - Sub
        * <P1> Two
            - act
                - assert
`
    const runDir = makeRunDir('qa_plan_phase4b_r1.md', draft)
    const result = await evaluate({ runDir, featureId: 'X-2', task: { feature_classification: 'user_facing' }, run: {} })

    expect(result.validators.find((v) => v.name === 'top_layers_within_allowed_taxonomy').ok).toBe(false)
    expect(result.quantitative.disallowed_top_layer_count).toBe(1)
  })

  it('does not require EndToEnd for non_user_facing', async () => {
    const draft = `Feature
- Core Functional Flows
    - Sub
        * <P1> SDK call
            - act
                - assert
- Security
    - Sub
        * <P1> Origin check
            - act
                - assert
`
    const runDir = makeRunDir('qa_plan_phase4b_r1.md', draft)
    const result = await evaluate({ runDir, featureId: 'X-3', task: { feature_classification: 'non_user_facing' }, run: {} })

    expect(result.validators.find((v) => v.name === 'endtoend_layer_present_when_user_facing').ok).toBe(true)
  })
})
