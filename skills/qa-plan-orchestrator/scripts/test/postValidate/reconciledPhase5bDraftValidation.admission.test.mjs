import { afterEach, expect, it } from 'vitest'
import { mkdtemp, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { assertReconciledPhase5bDraft } from '../../lib/postValidate/reconciledPhase5bDraftValidation.mjs'
import { loadVerifiedExecutableQualityProof } from '../../lib/spineEvidence/spineProjectionIo.mjs'
import { projectionFixture } from '../spineEvidence/fixtures/projectionFixture.mjs'
import { reconciledProjection, writeAdmission } from './fixtures/reconciledProjection.mjs'

const dirs = []
async function tempDir() {
  const dir = await mkdtemp(join(tmpdir(), 'reconciled-admission-'))
  dirs.push(dir)
  return dir
}
afterEach(async () => { await Promise.all(dirs.splice(0).map(dir => rm(dir, { recursive: true, force: true }))) })

it('accepts real XF reconciliation with classified technical wording and only a persisted run stamp', async () => {
  const runDir = await tempDir()
  const { args, planText, packet } = await reconciledProjection(runDir)
  await writeAdmission(runDir, 'task.json', args.state.task)
  await writeAdmission(runDir, 'run.json', { spine_coverage_contract_version: 1 })
  expect(packet.receipt.status).toBe('accepted')
  expect(planText).toContain('body.filterOption')
  const proof = await loadVerifiedExecutableQualityProof({ runDir, featureId: 'FIX-1', task: args.state.task, planText })
  expect(proof.status).toBe('pass')
  await expect(assertReconciledPhase5bDraft(args)).resolves.toBe(args.reconciledDraftPath)
})

it.each(['task.json', 'run.json', 'receipt-only'])('admits current technical proof through %s without the caller stamp', async name => {
  const runDir = await tempDir()
  const { args } = await reconciledProjection(runDir)
  if (name !== 'receipt-only') await writeAdmission(runDir, name, { spine_coverage_contract_version: 1 })
  await expect(assertReconciledPhase5bDraft(args)).resolves.toBe(args.reconciledDraftPath)
})

it('retains the stamped current-proof positive', async () => {
  const { args } = await reconciledProjection(await tempDir())
  const state = { task: { ...args.state.task, spine_coverage_contract_version: 1 } }
  await expect(assertReconciledPhase5bDraft({ ...args, state })).resolves.toBe(args.reconciledDraftPath)
})

it.each(['changed', 'missing'])('rejects a %s current UI witness even when remaining wording is concrete', async kind => {
  const { args, planText } = await reconciledProjection(await tempDir(), projectionFixture())
  const action = 'Select Replace Report Filter with a copy of this filter.'
  expect(planText).toContain(action)
  await writeFile(args.reconciledDraftPath, planText.replace(action, kind === 'changed' ? 'Open the saved report.' : ''))
  await expect(assertReconciledPhase5bDraft(args)).rejects.toThrow(/PLAN_SPINE_COVERAGE_INVALID/)
})

it.each(['run-stamp', 'projection-only'])('fails closed on a missing receipt with %s admission', async kind => {
  const runDir = await tempDir()
  const { args } = await reconciledProjection(runDir, projectionFixture())
  if (kind === 'run-stamp') await writeAdmission(runDir, 'run.json', { spine_coverage_contract_version: 1 })
  await rm(join(runDir, 'context/spine_coverage_receipt.json'))
  await expect(assertReconciledPhase5bDraft(args)).rejects.toThrow(/ENOENT/)
})

it('rejects stale receipt generation without any in-memory or persisted stamps', async () => {
  const runDir = await tempDir()
  const { args } = await reconciledProjection(runDir, projectionFixture())
  await writeAdmission(runDir, 'context/spine_obligation_bindings.json', { execution_projection: {} })
  await expect(assertReconciledPhase5bDraft(args)).rejects.toThrow(/SPINE_COVERAGE_STALE|SPINE_GENERATION_CONFLICT/)
})

it('rejects current mapping drift before accepting valid classified wording', async () => {
  const runDir = await tempDir()
  const { args } = await reconciledProjection(runDir)
  await writeAdmission(runDir, 'spine_mapping.json', {})
  await expect(assertReconciledPhase5bDraft(args)).rejects.toThrow(/PLAN_SPINE_COVERAGE_INVALID/)
})

it.each(['caller', 'task.json', 'run.json'])('rejects unsupported %s contract versions', async name => {
  const runDir = await tempDir()
  const { args } = await reconciledProjection(runDir, projectionFixture())
  const task = { feature_id: 'FIX-1', spine_coverage_contract_version: 2 }
  if (name !== 'caller') await writeAdmission(runDir, name, task)
  const currentArgs = name === 'caller' ? { ...args, state: { task } } : args
  await expect(assertReconciledPhase5bDraft(currentArgs)).rejects.toThrow(/SPINE_COVERAGE_CONTRACT_UNSUPPORTED/)
})

it('skips unchanged or absent reconciliation paths before reading malformed strict metadata', async () => {
  const runDir = await tempDir()
  await writeFile(join(runDir, 'run.json'), '{invalid')
  const args = { featureId: 'FIX-1', runDir, draftPath: join(runDir, 'missing.md'), state: { task: {} } }
  await expect(assertReconciledPhase5bDraft({ ...args, reconciledDraftPath: args.draftPath })).resolves.toBe(args.draftPath)
  await expect(assertReconciledPhase5bDraft(args)).resolves.toBe(args.draftPath)
})

it.each([false, true])('retains truly legacy behavior (generic action: %s)', async generic => {
  const runDir = await tempDir()
  const draftPath = join(runDir, 'original.md')
  const reconciledDraftPath = join(runDir, 'reconciled.md')
  const action = generic
    ? 'Exercise the source-backed change on the named product surface with the applicable fixture and supported user.'
    : 'Open the report and save the selected qualification as a filter'
  const plan = ['Plan', '- Core Functional Flows', '    - Save filter',
    '        * <P0> Save a selected qualification', `            - ${action}`,
    '                - The saved filter contains the selected qualification'].join('\n')
  await writeFile(reconciledDraftPath, plan)
  const result = assertReconciledPhase5bDraft({ featureId: 'FIX-1', runDir, draftPath, reconciledDraftPath, state: { task: {} } })
  if (generic) await expect(result).rejects.toThrow(/PHASE5B_RECONCILED_DRAFT_INVALID[\s\S]*GENERIC_ACTION/)
  else await expect(result).resolves.toBe(reconciledDraftPath)
})
