/**
 * Unit tests for object-provisioning/depClassifierDispatch.mjs's input read, extracted
 * from dependencyClassificationStage.mjs's runDependencyClassification.
 *
 * These two files are exactly what trace/stageDeclaredIo.mjs declares as the
 * dependency_classification stage's REQUIRED context inputs — the rest of that
 * stage's declared set is the state files loadState reads on every stage plus the
 * optional events.jsonl. That registry's completeness gate turns "declared but
 * absent" into a violation, so the pairing is load-bearing: it is asserted here
 * against the registry itself rather than restated by hand.
 */

import { describe, it, expect } from 'vitest'
import { mkdtempSync, mkdirSync, writeFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, sep } from 'node:path'
import { readDepClassifierInputs } from '../../lib/object-provisioning/depClassifierDispatch.mjs'
import { declaredStageIo } from '../../lib/trace/stageDeclaredIo.mjs'
import { parseQaPlan } from '../../lib/test-plan/parseQaPlan.mjs'

const PLAN = '# QA Plan\n- Core\n  - Basic\n    - Scenario A <P1>\n      - Do step\n        - Verify result\n'

async function withRunDir(fn) {
  const runDir = mkdtempSync(join(tmpdir(), 'dep-dispatch-'))
  mkdirSync(join(runDir, 'context'), { recursive: true })
  try {
    return await fn(runDir)
  } finally {
    rmSync(runDir, { recursive: true, force: true })
  }
}

describe('readDepClassifierInputs', () => {
  it('reads the plan and the envs structure, and parses the plan once', async () => {
    await withRunDir(async (runDir) => {
      writeFileSync(join(runDir, 'context', 'qa_plan_input.md'), PLAN)
      writeFileSync(join(runDir, 'context', 'environment.json'), JSON.stringify({ user: 'mstr1' }))

      const { qaPlanText, envInfo, parsedPlan } = await readDepClassifierInputs(runDir)
      expect(qaPlanText).toBe(PLAN)
      expect(envInfo).toEqual({ user: 'mstr1' })
      // The parse is of the text this function just read, not of a path re-resolved
      // downstream — asserted against parseQaPlan directly rather than a magic count.
      expect(parsedPlan).toEqual(parseQaPlan(PLAN))
      expect(parsedPlan.scenarios.length).toBeGreaterThan(0)
    })
  })

  it('falls back to {} for a missing environment.json — an absent envs file is not fatal', async () => {
    await withRunDir(async (runDir) => {
      writeFileSync(join(runDir, 'context', 'qa_plan_input.md'), PLAN)
      expect((await readDepClassifierInputs(runDir)).envInfo).toEqual({})
    })
  })

  it('propagates a SyntaxError for a corrupt-but-present environment.json', async () => {
    await withRunDir(async (runDir) => {
      writeFileSync(join(runDir, 'context', 'qa_plan_input.md'), PLAN)
      writeFileSync(join(runDir, 'context', 'environment.json'), '{ not json')
      await expect(readDepClassifierInputs(runDir)).rejects.toThrow(SyntaxError)
    })
  })

  it('a missing QA plan is fatal — it is the classifier’s whole input', async () => {
    await withRunDir(async (runDir) => {
      await expect(readDepClassifierInputs(runDir)).rejects.toThrow(/ENOENT/)
    })
  })

  // Scoped to the two REQUIRED context reads this module owns. The stage's full
  // declared-input set is larger — the state files loadState reads on every stage
  // and the optional events.jsonl the dispatcher counts spawns from — and pinning
  // it here would make every honest addition to that table fail in a file about
  // this module's reads. stageDeclaredIo.test.mjs owns the whole-set assertion.
  it('reads exactly the paths stageDeclaredIo declares as this stage’s required context inputs', async () => {
    await withRunDir(async (runDir) => {
      const declaredInputs = declaredStageIo('dependency_classification', runDir)
        .filter((e) => e.direction === 'in' && e.declared && e.path.includes(`${sep}context${sep}`))
        .map((e) => e.path)
      expect(declaredInputs).toEqual([
        join(runDir, 'context', 'qa_plan_input.md'),
        join(runDir, 'context', 'environment.json'),
      ])

      // Both declared inputs present -> the read succeeds. The registry's completeness
      // gate treats a declared-but-absent path as a violation, so this module must keep
      // reading both of them for that declaration to stay honest.
      writeFileSync(declaredInputs[0], PLAN)
      writeFileSync(declaredInputs[1], JSON.stringify({ user: 'mstr1' }))
      const { qaPlanText, envInfo } = await readDepClassifierInputs(runDir)
      expect(qaPlanText).toBe(PLAN)
      expect(envInfo).toEqual({ user: 'mstr1' })
    })
  })
})
