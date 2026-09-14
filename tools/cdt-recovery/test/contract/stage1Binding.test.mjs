import { createHash } from 'node:crypto'
import { execFileSync } from 'node:child_process'
import { existsSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { SMALL_BINARY_TIMEOUT_MS } from '../../../../test-support/childTimeouts.mjs'
import { assessReadiness } from '../../scripts/lib/contract/readiness.mjs'
import { repoRoot } from './fixtures/contract.mjs'
import { currentRevisionIssues } from './fixtures/revisionCompatibility.mjs'

const POLICY = 'docs/handoffs/evidence/customer-defect-trends-recovery/s1/stage1-pr-candidate-policy.json'
const PACKET = 'docs/handoffs/evidence/customer-defect-trends-recovery/s1/stage1-quality-remediation-work-items.json'
const PLAN = 'docs/handoffs/evidence/customer-defect-trends-recovery/s1/implementation-plan.json'
const CONTRACT = 'docs/plans/customer-defect-trends-recovery/execution-contract.json'
const FOCUSED = 'docs/plans/customer-defect-trends-recovery/stage1-plan.md'
const GATE = 'docs/handoffs/evidence/customer-defect-trends-recovery/s1/gate-format-extension-work-items.json'
const STAGE_IDS = ['S1.1', 'S1.2', 'S1.3', 'S1.4', 'S1.5', 'S1.G1', 'S1.Q1', 'S1.Q2']
const REQUIREMENTS = ['R01', 'R05', 'R06', 'R09', 'R12', 'R15']
const CAPTURE = ['tools/cdt-recovery/scripts/capture.mjs', 'tools/cdt-recovery/test/cli/capture.test.mjs']
const CDT = 'skills/customer-defect-trends/scripts/test'
const MIGRATE = `${CDT}/runtime/migrateRelease.test.mjs`
const FINALIZE = `${CDT}/refresh/assessmentFinalization.test.mjs`
const G1 = 'tools/cdt-recovery/test/evidence/inventoryRegistryGate.test.mjs'
const T = ' -t "closure gate accepts explicitly declared metadata-only delta through a lineage inventory registry"'
const OWNED = [
  'tools/cdt-recovery/scripts/lib/evidence/lineageChain.mjs',
  'tools/cdt-recovery/scripts/lib/evidence/closureOutcomes.mjs',
  'tools/cdt-recovery/test/quality/stage1CandidateStandards.test.mjs',
  'tools/cdt-recovery/test/contract/stage1Binding.test.mjs',
  'tools/cdt-recovery/test/contract/schemaAmendments.test.mjs',
  'tools/cdt-recovery/test/contract/fixtures/contract.mjs',
  'tools/cdt-recovery/test/evidence/evidenceLineageDelta.test.mjs',
  'tools/cdt-recovery/test/evidence/inventoryRegistryGate.test.mjs',
  'tools/cdt-recovery/test/evidence/fixtures/lineage.mjs',
  'tools/cdt-recovery/test/evidence/fixtures/evidenceReuseGate.mjs',
  'tools/cdt-recovery/test/evidence/fixtures/temporaryRepository.mjs',
]
const A11 = ['npx', 'vitest', 'run', `${CDT}/http/releaseSelectionContract.test.mjs`, `${CDT}/http/releaseSelectionFailures.test.mjs`,
  `${CDT}/migration/legacyRelease.test.mjs`, MIGRATE, `${CDT}/projection/releaseBundle.test.mjs`, `${CDT}/refresh/releaseBundle.test.mjs`,
  `${CDT}/analytics/releaseBundle.test.mjs`, `${CDT}/analytics/releaseReadiness.test.mjs`, 'tools/cdt-recovery/test/cli/capture.test.mjs']
const FOCUSED_A11 = `npx vitest run ${CDT}/http/releaseSelectionContract.test.mjs ${CDT}/http/releaseSelectionFailures.test.mjs ${CDT}/migration/legacyRelease.test.mjs ${MIGRATE} ${CDT}/refresh/releaseBundle.test.mjs ${CDT}/projection/releaseBundle.test.mjs ${CDT}/analytics/releaseBundle.test.mjs ${CDT}/analytics/releaseReadiness.test.mjs`
const S13_CMD1 = `npx vitest run ${CDT}/analytics/releaseBundle.test.mjs ${CDT}/refresh/releaseBundle.test.mjs ${CDT}/analytics/releaseReadiness.test.mjs ${CDT}/refresh/releaseBundleFailures.test.mjs`
const S14_CMD1 = `npx vitest run ${CDT}/series ${CDT}/clock ${CDT}/source ${CDT}/refresh`
const G1_CMD1 = 'npx vitest run tools/cdt-recovery/test/contract/schema.test.mjs tools/cdt-recovery/test/contract/schemaAmendments.test.mjs tools/cdt-recovery/test/contract/dispatch.test.mjs tools/cdt-recovery/test/evidence/receipts.test.mjs tools/cdt-recovery/test/evidence/packet.test.mjs tools/cdt-recovery/test/evidence/runtime.test.mjs tools/cdt-recovery/test/evidence/evidenceLineage.test.mjs tools/cdt-recovery/test/evidence/evidenceLineageDelta.test.mjs tools/cdt-recovery/test/evidence/evidenceReuseGate.test.mjs tools/cdt-recovery/test/evidence/inventoryRegistryGate.test.mjs'
const TESTS_SHA = {
  A11: 'b28b31b9b8203aacc461344399db1514e8a462dae7c0096498aaa1781e4386c6',
  'S1.2': 'aadafbe3290cb48baa459f59100f795e15caaaac643b68202fe55c1b71671296',
  'S1.3': 'dc60bb00c7923de71b8dd4a0adf803c68c280b307a69b53c1324a1ca3e2658f7',
  'S1.4': 'abed2f08868e03188eb0938efdc588580718c3da5811f50fc3d1a0f3510cfff2',
  'S1.5': 'bf1fd241e986d3699c5ba2db6be765b8611d0f98b639c5b7bbdd0598ed9dedce',
  'S1.G1': 'ff0894f5e9192ebcc7a33efd08b7bebe96560a4e3392a44fd833cfb3a796eb12',
}
const METADATA_ONLY_CHANGES = [
  'docs/handoffs/2026-09-13-customer-defect-trends-stage1-preparation.md',
  'docs/handoffs/evidence/customer-defect-trends-recovery/s1/gate-format-extension-cold-review.json',
  'docs/handoffs/evidence/customer-defect-trends-recovery/s1/gate-format-extension-cross-stage-review.json',
  'docs/handoffs/evidence/customer-defect-trends-recovery/s1/gate-format-extension-plan.md',
  'docs/handoffs/evidence/customer-defect-trends-recovery/s1/gate-format-extension-readiness.json',
  'docs/handoffs/evidence/customer-defect-trends-recovery/s1/gate-format-extension-test-receipt.json',
  'docs/handoffs/evidence/customer-defect-trends-recovery/s1/gate-format-extension-work-items.json',
  'docs/handoffs/evidence/customer-defect-trends-recovery/s1/implementation-plan.json',
  'docs/handoffs/evidence/customer-defect-trends-recovery/s1/stage1-pr-candidate-policy.json',
  'docs/handoffs/evidence/customer-defect-trends-recovery/s1/stage1-quality-remediation-cold-review.json',
  'docs/handoffs/evidence/customer-defect-trends-recovery/s1/stage1-quality-remediation-cross-stage-review.json',
  'docs/handoffs/evidence/customer-defect-trends-recovery/s1/stage1-quality-remediation-plan.md',
  'docs/handoffs/evidence/customer-defect-trends-recovery/s1/stage1-quality-remediation-readiness.json',
  'docs/handoffs/evidence/customer-defect-trends-recovery/s1/stage1-quality-remediation-test-receipt.json',
  'docs/handoffs/evidence/customer-defect-trends-recovery/s1/stage1-quality-remediation-work-items.json',
  'docs/handoffs/evidence/customer-defect-trends-recovery/s1/stage1-quality-test-title-census.json',
  'skills/customer-defect-trends/scripts/test/analytics/fixtures/releaseBundle.mjs',
  'skills/customer-defect-trends/scripts/test/analytics/releaseReadiness.test.mjs',
  'skills/customer-defect-trends/scripts/test/classification/decisionContextCompatibility.test.mjs',
  'skills/customer-defect-trends/scripts/test/classification/fixtures/decisionContext.mjs',
  'skills/customer-defect-trends/scripts/test/classification/readerStateProjection.test.mjs',
  'skills/customer-defect-trends/scripts/test/http/fixtures/releaseSelection.mjs',
  'skills/customer-defect-trends/scripts/test/http/releaseSelectionFailures.test.mjs',
  'skills/customer-defect-trends/scripts/test/migration/fixtures/legacyRelease.mjs',
  'skills/customer-defect-trends/scripts/test/refresh/assessmentConflict.test.mjs',
  'skills/customer-defect-trends/scripts/test/refresh/assessmentFinalization.test.mjs',
  'skills/customer-defect-trends/scripts/test/refresh/assessmentPersistence.test.mjs',
  'skills/customer-defect-trends/scripts/test/refresh/fixtures/assessment.mjs',
  'skills/customer-defect-trends/scripts/test/refresh/fixtures/releaseBundle.mjs',
  'skills/customer-defect-trends/scripts/test/refresh/releaseBundleFailures.test.mjs',
  'skills/customer-defect-trends/scripts/test/runtime/fixtures/migrateRelease.mjs',
  'skills/customer-defect-trends/scripts/test/runtime/migrateRelease.test.mjs',
  'tools/cdt-recovery/scripts/lib/evidence/closureOutcomes.mjs',
  'tools/cdt-recovery/scripts/lib/evidence/lineageChain.mjs',
  'tools/cdt-recovery/test/contract/fixtures/contract.mjs',
  'tools/cdt-recovery/test/contract/schemaAmendments.test.mjs',
  'tools/cdt-recovery/test/contract/stage1Binding.test.mjs',
  'tools/cdt-recovery/test/evidence/evidenceLineageDelta.test.mjs',
  'tools/cdt-recovery/test/evidence/fixtures/evidenceReuseGate.mjs',
  'tools/cdt-recovery/test/evidence/fixtures/lineage.mjs',
  'tools/cdt-recovery/test/evidence/fixtures/temporaryRepository.mjs',
  'tools/cdt-recovery/test/evidence/inventoryRegistryGate.test.mjs',
  'tools/cdt-recovery/test/quality/stage1CandidateStandards.test.mjs',
]

function readJson(path) {
  return JSON.parse(readFileSync(path.startsWith('/') ? path : join(repoRoot, path), 'utf8'))
}
function sha(value) {
  return createHash('sha256').update(typeof value === 'string' || Buffer.isBuffer(value) ? value : JSON.stringify(value)).digest('hex')
}
function item(plan, id) {
  return plan.workItems.find((row) => row.id === id)
}
function pathsOf(rows) {
  return (rows ?? []).map((row) => row.path)
}
function same(actual, expected) {
  return JSON.stringify(actual) === JSON.stringify(expected)
}
function miss(label, ok) {
  return ok ? [] : [label]
}
function gitLines(args) {
  return execFileSync('git', args, { cwd: repoRoot, encoding: 'utf8', timeout: SMALL_BINARY_TIMEOUT_MS }).trim().split('\n').filter(Boolean)
}

function selectSource(source, files) {
  const { selector } = source
  if (selector === 'paths[]') return readJson(source.path).paths ?? []
  if (selector === 'exact path') return [source.path]
  if (selector.startsWith('exact path plus ')) return [source.path, selector.slice('exact path plus '.length)]
  if (selector === 'workItems[id=S1.G1].greenChange.files[].path') return pathsOf(item(files.plan, 'S1.G1').greenChange.files)
  if (selector.startsWith('pathIndex[path starts ')) {
    return pathsOf(files.gate.pathIndex.filter((row) => row.path.startsWith(selector.slice(22, selector.indexOf('].path')))))
  }
  if (selector === 'pathIndex plus workItems[].greenChange.files[].path') {
    return [...new Set([...pathsOf(files.packet.pathIndex), ...files.packet.workItems.flatMap((row) => pathsOf(row.greenChange.files))])]
  }
  return []
}

function deriveCandidates(policy, files) {
  const proposed = new Set(files.packet.pathIndex.filter((row) => row.status === 'proposed').map((row) => row.path))
  const changed = new Set([...gitLines(['diff', '--name-only', policy.fixedPoint]), ...gitLines(['diff', '--cached', '--name-only', policy.fixedPoint]),
    ...gitLines(['ls-files', '--others', '--exclude-standard'])])
  const union = policy.includeRule.sources.flatMap((source) => selectSource(source, files))
    .filter((path, index, rows) => rows.indexOf(path) === index)
  return union.filter((path) => {
    const excluded = policy.excludeRule.exactPaths.includes(path) || policy.excludeRule.prefixes.some((prefix) => path.startsWith(prefix))
    return !excluded && (proposed.has(path) || changed.has(path))
  })
}

function runnerIssues(plan) {
  const [s12, s13, s14, s15, g1] = ['S1.2', 'S1.3', 'S1.4', 'S1.5', 'S1.G1'].map((id) => item(plan, id))
  const migrate = `npx vitest run ${MIGRATE}`
  const finalize = `npx vitest run ${FINALIZE}`
  const gate = `npx vitest run ${G1}${T}`
  return miss('stale S1.2/S1.3/S1.4/S1.5/S1.G1 runners', s12?.redTest.path.path === MIGRATE && s12.redTest.runnerCommand === migrate
    && s12.verification.commands[0] === migrate && s12.greenChange.files.some((row) => row.path === MIGRATE)
    && s13?.verification.commands[1] === S13_CMD1 && s14?.redTest.path.path === FINALIZE && s14.redTest.runnerCommand === finalize
    && s14.verification.commands[0] === finalize && s14.verification.commands[1] === S14_CMD1
    && s15?.verification.commands[2] === FOCUSED_A11 && g1?.redTest.path.path === G1 && g1.redTest.runnerCommand === gate
    && g1.verification.commands[0] === gate && g1.verification.commands[1] === G1_CMD1)
}

function identityIssues(files) {
  const { contract, plan, focused, packet, policy, preview } = files
  const stage = contract.stages['1']
  const a11 = stage.automated.find((row) => row.id === 'A1.1')
  const s15 = item(plan, 'S1.5')
  const index = new Set(pathsOf(plan.pathIndex))
  const capture = [...pathsOf(s15?.currentOwner.paths), ...pathsOf(s15?.greenChange.files)]
  const owned = OWNED.filter((path) => stage.ownedChanges.some((row) => row.path === path && row.disposition === 'proposed'))
  const candidates = deriveCandidates(policy, files)
  const foreign = candidates.filter((path) => policy.excludeRule.exactPaths.includes(path)
    || policy.excludeRule.prefixes.some((prefix) => path.startsWith(prefix)))
  const required = [...policy.includeRule.requiredGovernedArtifacts, ...policy.includeRule.requiredCapturePaths]
    .filter((path) => existsSync(path.startsWith('/') ? path : join(repoRoot, path)))
    .filter((path) => packet.pathIndex.some((row) => row.path === path && row.status === 'proposed')
      || gitLines(['diff', '--name-only', policy.fixedPoint, '--', path]).length > 0
      || gitLines(['ls-files', '--others', '--exclude-standard', '--', path]).length > 0)
  const lines = focused.split('\n')
  return [
    ...currentRevisionIssues(contract.revision, plan.stageBinding.contractRevision),
    ...miss('missing S1.Q1/S1.Q2 work-item IDs', same(stage.workItems, STAGE_IDS)),
    ...miss('missing eleven ownedChanges rows', same(owned, OWNED)),
    ...miss('revision-8 A1.1 argv missing the three split siblings', same(a11.argv, A11)),
    ...miss('canonical stageBinding.contractRevision is not 9', plan.stageBinding.contractRevision === 9),
    ...miss('missing R12 on stageBinding', same(plan.stageBinding.requirements, REQUIREMENTS)),
    ...miss('S1.3 requirementIds missing R12', same(item(plan, 'S1.3')?.requirementIds, ['R06', 'R09', 'R12'])),
    ...miss('absent capture provenance on S1.5', CAPTURE.every((path) => capture.includes(path))),
    ...miss('canonical workItems ids unequal to revision-9 stage list', same(plan.workItems.map((row) => row.id), STAGE_IDS)),
    ...miss('S1.Q1/S1.Q2 objects not copied from packet', same(item(plan, 'S1.Q1'), item(packet, 'S1.Q1')) && same(item(plan, 'S1.Q2'), item(packet, 'S1.Q2'))),
    ...miss('canonical pathIndex missing proposed remediation paths', packet.pathIndex.filter((row) => row.status === 'proposed').every((row) => index.has(row.path))),
    ...runnerIssues(plan),
    ...miss('focused stage1-plan.md line 7 work-item list', lines[6]?.includes('with exactly S1.1–S1.5, S1.G1, S1.Q1, and S1.Q2')),
    ...miss('focused stage1-plan.md line 93 work-item list', lines[92] === '**Work items:** S1.1, S1.2, S1.3, S1.4, S1.5, S1.G1, S1.Q1, S1.Q2.'),
    ...miss('focused A1.1 command', lines[98]?.includes(`\`${FOCUSED_A11}\``)),
    ...miss('amendments is not empty', same(contract.amendments, [])),
    ...miss('A1.1 expectedTests changed', sha(a11.expectedTests) === TESTS_SHA.A11),
    ...miss('work-item expectedTests changed', ['S1.2', 'S1.3', 'S1.4', 'S1.5', 'S1.G1'].every((id) => sha(item(plan, id).verification.expectedTests) === TESTS_SHA[id])),
    ...miss('foreign paths in policy-derived candidates', foreign.length === 0),
    ...miss('required governed/capture paths omitted', required.every((path) => candidates.includes(path))),
    ...miss('stale-preview used as commit recipe', !same(candidates, preview.paths)),
    ...miss('policy SHA drift', sha(readFileSync(join(repoRoot, POLICY))) === 'e2a2b700494d66c5b2d806db0ed07024d0c811e298b8db875e21800bcf7b8357'),
    ...miss('canonical plan is not gate-ready', assessReadiness({ contract: files.contract, stage: '1', sourceInventory: files.plan }).ready && assessReadiness({ contract: files.contract, stage: '1', sourceInventory: files.plan }).issues.length === 0),
  ]
}

describe('Stage 1 canonical binding', () => {
  it('Stage 1 canonical plan matches contract requirements work items and owned candidate paths', () => {
    const policy = readJson(POLICY)
    const plan = readJson(PLAN)
    const packet = readJson(PACKET)
    const files = { contract: readJson(CONTRACT), plan, focused: readFileSync(join(repoRoot, FOCUSED), 'utf8'), packet, policy,
      gate: readJson(GATE), preview: readJson(policy.includeRule.sources[0].path) }
    expect(identityIssues(files)).toEqual([])
  })

  it('Stage 1 metadataOnlyChanges is the exact sorted unique closure lineage list', () => {
    expect(readJson(CONTRACT).stages['1'].metadataOnlyChanges).toEqual(METADATA_ONLY_CHANGES)
  })
})
