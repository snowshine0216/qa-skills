import { mkdtemp, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { coverageBrief, validPlan } from './fixtures.mjs'
import { evaluateOutput, gateFor } from '../lib/armEvaluation.mjs'

const FAMILIES = ['jira', 'confluence', 'github', 'figma', 'wiki', 'xf']
const SHA = 'template-sha'
const RUN = { experiment: { template_sha256: SHA } }

async function seed(runDir) {
  await writeFile(join(runDir, 'coverage_brief.json'), `${JSON.stringify(coverageBrief)}\n`)
  await writeFile(join(runDir, 'source_snapshot.json'), `${JSON.stringify({ feature_id: 'BCIN-8194' })}\n`)
}

describe('evaluateOutput draft extra validators', () => {
  it('passes a contract-valid plan', async () => {
    const runDir = await mkdtemp(join(tmpdir(), 'qpo-v5-eval-ok-'))
    await seed(runDir)
    const evaluation = await evaluateOutput(runDir, 'draft', validPlan(SHA), RUN, FAMILIES)
    expect(evaluation.planValidation.blocking_gaps).toEqual([])
    expect(gateFor('draft', evaluation)).toMatchObject({ verdict: 'pass', violations: [] })
  })

  it('blocks a contract-valid plan with a trailing ## Usage section', async () => {
    const runDir = await mkdtemp(join(tmpdir(), 'qpo-v5-eval-usage-'))
    await seed(runDir)
    const plan = `${validPlan(SHA)}\n\n## Usage\n\n- input_tokens: 0\n`
    const evaluation = await evaluateOutput(runDir, 'draft', plan, RUN, FAMILIES)
    expect(evaluation.planValidation.blocking_gaps).toContain(
      'Draft markdown must not contain ## Usage; usage belongs in the phase output summary.',
    )
    expect(gateFor('draft', evaluation).verdict).toBe('fail')
  })

  it('blocks a contract-valid plan with EndToEnd on an indent-12 action line', async () => {
    const runDir = await mkdtemp(join(tmpdir(), 'qpo-v5-eval-e2e-'))
    await seed(runDir)
    const plan = validPlan(SHA).replace(
      '            - Open the saved Library report and select Snapshot delivery.',
      '            - Perform the EndToEnd evidence-backed check',
    )
    const evaluation = await evaluateOutput(runDir, 'draft', plan, RUN, FAMILIES)
    expect(evaluation.planValidation.blocking_gaps.some(
      (gap) => gap.includes('Implementation-heavy wording') && gap.includes('EndToEnd'),
    )).toBe(true)
    expect(gateFor('draft', evaluation).verdict).toBe('fail')
  })
})
