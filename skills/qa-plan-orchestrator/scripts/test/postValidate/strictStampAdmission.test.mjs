import { afterEach, expect, it } from 'vitest'
import { mkdtemp, mkdir, readFile, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { postValidatePhase4c } from '../../lib/postValidate/postValidatePhase4c.mjs'
import { postValidatePhase6 } from '../../lib/postValidate/postValidatePhase6.mjs'
import { writeProjectionPacket } from '../spineEvidence/fixtures/projectionFixture.mjs'
const roots = []
afterEach(async () => { await Promise.all(roots.splice(0).map(root => rm(root, { recursive: true, force: true }))) })
const phases = [
  ['phase4c', (root, state) => postValidatePhase4c('FIX-1', root, state), 'phase4a'],
  ['phase6', postValidatePhase6, 'phase5b'],
]

it.each(phases)('%s refuses absent-stamp missing authority before native draft progression', async (_, validate) => {
  const root = await mkdtemp(join(tmpdir(), 'phase-strict-missing-'))
  roots.push(root)
  await writeProjectionPacket(root)
  await writeFile(join(root, 'run.json'), '{"spine_coverage_contract_version":1}')
  await rm(join(root, 'context/spine_coverage_receipt.json'))
  const state = { task: { feature_id: 'FIX-1' }, run: { spine_coverage_contract_version: 1 } }
  await expect(validate(root, state)).rejects.toThrow(/spine_coverage_receipt|SPINE_COVERAGE/)
  expect(state.task.current_phase).toBeUndefined()
})

it.each(phases)('%s executes strict proof for a valid unstamped recovered projection', async (phase, validate, previous) => {
  const root = await mkdtemp(join(tmpdir(), 'phase-strict-present-'))
  roots.push(root)
  const packet = await writeProjectionPacket(root)
  await writeFile(join(root, 'run.json'), '{"spine_coverage_contract_version":1}')
  await mkdir(join(root, 'drafts'))
  await writeFile(join(root, `drafts/qa_plan_${previous}_r1.md`), packet.planText)
  await writeFile(join(root, `drafts/qa_plan_${phase}_r1.md`), packet.planText)
  if (phase === 'phase6') await writeFile(join(root, 'context/quality_delta_FIX-1.md'), 'No changes.\n')
  // Other native quality gates still run; inspect their actual recorded source proof.
  await validate(root, { task: { feature_id: 'FIX-1' }, run: {} }).catch(() => {})
  const record = JSON.parse(await readFile(join(root, `eval/${phase}_post_validation.json`), 'utf8'))
  expect(record.validators.filter(row => /strict_source_obligation/.test(row.name))).toEqual([
    expect.objectContaining({ ok: true, failures: [] }),
  ])
})
