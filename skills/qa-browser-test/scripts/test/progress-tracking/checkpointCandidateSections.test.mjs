import { afterEach, expect, it } from 'vitest'
import { mkdir, mkdtemp, realpath, rm, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import { freezeManifest } from '../../lib/coverage-contract/manifestFreeze.mjs'
import { createCheckpointPresentation } from '../../lib/test-plan/checkpointPresentation.mjs'
import { stageDescriptionCandidate } from '../../lib/test-plan/checkpointDescriptionCandidate.mjs'
import { loadMigrationBaseline, stageMigrationCandidate } from '../../lib/run-artifacts/checkpointMigrationCandidate.mjs'
import { initializeProgressStore, mutateProgressUnit } from '../../lib/progress-tracking/progressStore.mjs'
import { readProgress } from '../../lib/progress-tracking/progressRepository.mjs'
import { updateCheckBoxById } from '../../lib/progress-tracking/progressMdWriter.mjs'
import { sha256Bytes } from '../../../../../lib/canonical-json.mjs'

const roots = []
afterEach(async () => { await Promise.all(roots.splice(0).map((root) => rm(root, { recursive: true, force: true }))) })

function fixture(format) {
  const sourcePlanBytes = 'Safe synthetic plan\n- Formatting\n    - Sort panel\n        - Sort <P1>\n            - Open Sort\n                - Sort appears\n'
  const sourcePlanSha256 = sha256Bytes(sourcePlanBytes)
  const execution_units = ['authoring', 'editing', 'consumption'].map((mode) => ({
    id: `scenario-01--Library-Report--${mode}`, source_scenario_id: 'scenario-01',
    surface: 'Library-Report', mode, kind: 'browser', coverage_depth: 'master',
  }))
  const checks = execution_units.map((unit, i) => ({ check_id: String(i + 1).repeat(64), unit_id: unit.id,
    source_scenario_id: 'scenario-01', check_kind: 'acceptance', action: 'Open Sort', expected: 'Sort appears', status_kind: 'required' }))
  const coverageManifest = freezeManifest({ coverage_contract_version: 2, content_hash: 'a'.repeat(64),
    source_scenarios: [{ id: 'scenario-01', title: 'Sort' }], execution_units, checks, dependencies: [],
    expected_counts: { browser_units: 3, checks: 3 } })
  const parsedPlan = { scenarios: [{ id: 'scenario-01', steps: [{ action: 'Open Sort', expected: 'Sort appears' }] }] }
  const entries = checks.map((check) => ({ unit_id: check.unit_id, check_id: check.check_id,
    text: 'Open Sort; the Sort panel appears.', source_refs: [{ scenario_id: 'scenario-01', step_index: 0 }] }))
  const checkpointPresentation = createCheckpointPresentation({ manifest: coverageManifest, parsedPlan, sourcePlanSha256, entries })
  return { coverageManifest, parsedPlan, sourcePlanBytes, sourcePlanSha256,
    checkpointPresentation: format === 'prose' ? checkpointPresentation : null,
    envInfo: {}, objectsAggregate: null, planAccess: null }
}

async function seedRun(context, label) {
  const runDir = await realpath(await mkdtemp(join(tmpdir(), `checkpoint-${label}-`)))
  roots.push(runDir)
  await mkdir(join(runDir, 'context'))
  await writeFile(join(runDir, 'context/qa_plan_input.md'), context.sourcePlanBytes)
  await writeFile(join(runDir, 'coverage_execution_manifest.json'), JSON.stringify(context.coverageManifest))
  await initializeProgressStore(runDir, context)
  return runDir
}

async function addFencedSetup(runDir, context, fence, { pass = false } = {}) {
  const example = `1. [ ] Keep Setup bytes.\n${fence}text\n**Checks:**\n## Literal H2\n### Literal H3\n### ${context.coverageManifest.execution_units[1].id} — Literal unit heading\n${fence}\n`
  for (const [index, unit] of context.coverageManifest.execution_units.entries()) {
    await mutateProgressUnit(runDir, unit.id, 'planner', (text) => text.replace('**Setup:**\n', `**Setup:**\n${example}`), context)
    if (pass && index === 1) {
      const check = context.coverageManifest.checks.find((row) => row.unit_id === unit.id)
      await mutateProgressUnit(runDir, unit.id, 'runtime', (text) => updateCheckBoxById(text, check.check_id, 'pass', { ...context, unitId: unit.id }))
    }
    await mutateProgressUnit(runDir, unit.id, 'planner', (text) => text.includes('**Notes:**')
      ? text.replace('**Notes:**', '**Notes:**\nKeep this Notes line.\n')
      : `${text.trimEnd()}\n**Notes:**\nKeep this Notes line.\n`, context)
  }
  return example
}

function rewrittenPresentation(context) {
  const entries = context.checkpointPresentation.entries.map((entry) => ({ ...entry, text: 'Open Sort again; observe the saved panel.' }))
  return createCheckpointPresentation({ manifest: context.coverageManifest, parsedPlan: context.parsedPlan,
    sourcePlanSha256: context.sourcePlanSha256, entries })
}

it.each(['```', '~~~'])('stages a prose rewrite with fenced Checks literals in Setup (%s)', async (fence) => {
  const context = fixture('prose')
  const runDir = await seedRun(context, 'rewrite')
  const example = await addFencedSetup(runDir, context, fence, { pass: true })
  const before = await readProgress(runDir, context)
  const output = join(runDir, 'rewrite-candidate')
  await stageDescriptionCandidate(join(output, 'test_progress'), before, { ...context, checkpointPresentation: rewrittenPresentation(context) })
  const candidate = await readProgress(output, { ...context, checkpointPresentation: rewrittenPresentation(context) })
  expect(candidate.parsed.scenarios.flatMap((unit) => unit.checks).map((check) => check.status)).toEqual(['pending', 'pass', 'pending'])
  expect(candidate.assembledText.match(/Open Sort again; observe the saved panel\./g)).toHaveLength(3)
  expect(candidate.assembledText.split(example)).toHaveLength(4)
  expect(candidate.assembledText.match(/Keep this Notes line\./g)).toHaveLength(3)
  expect((await readProgress(runDir, context)).assembledText).toBe(before.assembledText)
})

it.each(['```', '~~~'])('stages legacy migration with fenced Checks literals in Setup (%s)', async (fence) => {
  const context = fixture('legacy')
  const runDir = await seedRun(context, 'migration')
  const example = await addFencedSetup(runDir, context, fence, { pass: true })
  const before = await readProgress(runDir, context)
  const baseline = await loadMigrationBaseline(runDir)
  const presentation = createCheckpointPresentation({ manifest: context.coverageManifest, parsedPlan: context.parsedPlan,
    sourcePlanSha256: context.sourcePlanSha256, entries: fixture('prose').checkpointPresentation.entries })
  const output = join(runDir, 'migration-candidate')
  await stageMigrationCandidate(join(output, 'test_progress'), baseline, context, presentation)
  const candidate = await readProgress(output, { ...context, checkpointPresentation: presentation })
  expect(candidate.parsed.scenarios.flatMap((unit) => unit.checks).map((check) => check.status)).toEqual(['pending', 'pass', 'pending'])
  expect(candidate.assembledText.match(/Open Sort; the Sort panel appears\./g)).toHaveLength(3)
  expect(candidate.assembledText.split(example)).toHaveLength(4)
  expect(candidate.assembledText.match(/Keep this Notes line\./g)).toHaveLength(3)
  expect((await readProgress(runDir, context)).assembledText).toBe(before.assembledText)
})
