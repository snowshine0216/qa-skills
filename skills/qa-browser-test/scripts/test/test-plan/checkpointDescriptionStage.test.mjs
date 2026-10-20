import { it, expect, afterEach } from 'vitest'
import { access, readFile, rm, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { dispatchV2PlannerWave } from '../../lib/test-plan/testPlanV2Dispatch.mjs'
import { buildDescriptionPackets } from '../../lib/test-plan/checkpointDescriptionContext.mjs'
import { loadState } from '../../lib/run-context/workflowState.mjs'
import { readEvents } from '../../lib/unit-commit/eventsLogger.mjs'
import { authoringFixture, captureWave, draftFor } from './checkpointAuthoring.fixtures.mjs'
const roots = []
afterEach(async () => { await Promise.all(roots.splice(0).map((d) => rm(d, { recursive: true, force: true }))) })
it('stages descriptions before any canonical tree; valid drafts resume into normal Setup planning', async () => {
  const f = await authoringFixture(); roots.push(f.runDir)
  const wave = await captureWave(dispatchV2PlannerWave(f.state, { runDir: f.runDir }))
  expect(wave.requests[0].dispatch.args.output_format).toBe('json')
  await expect(access(join(f.runDir, 'test_progress'))).rejects.toThrow()
  const packets = buildDescriptionPackets(f)
  for (const request of wave.requests) await writeFile(request.dispatch.args.output_file, JSON.stringify(draftFor(f, packets.find((p) => p.id === request.packet_id))))
  const state = await loadState(f.runDir)
  const setup = await captureWave(dispatchV2PlannerWave(state, { runDir: f.runDir }))
  expect(setup.requests[0].dispatch.args.output_format).toBe('markdown')
  const descriptor = JSON.parse(await readFile(join(f.runDir, 'test_progress/manifest.json'), 'utf8'))
  expect(descriptor.checkpoint_presentation.format).toBe('prose-v1')
  expect((await readEvents(f.runDir)).filter((e) => e.kind === 'checkpoint_description_dispatched')).toHaveLength(wave.requests.length)
})
it('missing or invalid staged JSON exhausts exactly three packet attempts without spending shard attempts', async () => {
  const f = await authoringFixture(); roots.push(f.runDir)
  for (let i = 0; i < 3; i++) await captureWave(dispatchV2PlannerWave(await loadState(f.runDir), { runDir: f.runDir }))
  await expect(dispatchV2PlannerWave(await loadState(f.runDir), { runDir: f.runDir })).rejects.toThrow(/3.*attempt/)
  expect((await readEvents(f.runDir)).filter((e) => e.kind === 'spawn' && e.stage === 'test_plan')).toHaveLength(0)
})
it('reuses only valid packet outputs after a partial resume and rejects source-stale paths', async () => {
  const f = await authoringFixture(); roots.push(f.runDir)
  // Force more than one packet without changing production ceilings by adding source context.
  const source = f.sourcePlanBytes.replace('Open Sort', `Open Sort ${'safe detail '.repeat(3200)}`)
  await writeFile(join(f.runDir, 'context/qa_plan_input.md'), source)
  const { freezeManifest } = await import('../../lib/coverage-contract/manifestFreeze.mjs')
  const manifest = freezeManifest({ ...f.coverageManifest, checks: f.coverageManifest.checks.map((c) => ({ ...c, check_kind: 'iteration' })) })
  await writeFile(join(f.runDir, 'coverage_execution_manifest.json'), JSON.stringify(manifest))
  const { loadDescriptionContext, runCheckpointDescriptionStage } = await import('../../lib/test-plan/checkpointDescriptionStage.mjs')
  const context = await loadDescriptionContext(f.runDir)
  const packets = buildDescriptionPackets(context)
  expect(packets.length).toBe(2)
  const wave = await captureWave(runCheckpointDescriptionStage(await loadState(f.runDir), { runDir: f.runDir }))
  const entry = { ...f.checkpointPresentation.entries[0] }
  // The fixture's acceptance action must match its changed source pair.
  const packet = packets[0], valid = { ...draftFor(f, packet), coverage_manifest_content_hash: manifest.content_hash, source_plan_sha256: context.sourcePlanSha256, entries: [entry] }
  await writeFile(wave.requests[0].dispatch.args.output_file, JSON.stringify(valid))
  const resumed = await captureWave(runCheckpointDescriptionStage(await loadState(f.runDir), { runDir: f.runDir }))
  expect(resumed.requests).toHaveLength(1)
  expect(resumed.requests[0].packet_id).toBe(packets[1].id)
  expect(JSON.parse(await readFile(wave.requests[0].dispatch.args.output_file, 'utf8'))).toEqual(valid)
})
it('new v2 renders acceptance, exact-value iteration and conditional secondary parity with unchanged IDs', async () => {
  const f = await authoringFixture(); roots.push(f.runDir)
  const { freezeManifest } = await import('../../lib/coverage-contract/manifestFreeze.mjs')
  const { createCheckpointPresentation } = await import('../../lib/test-plan/checkpointPresentation.mjs')
  const units = f.coverageManifest.execution_units.map((u, i) => ({ ...u, coverage_depth: i ? 'secondary' : 'master' }))
  const checks = [f.coverageManifest.checks[0], { ...f.coverageManifest.checks[0], check_id: '3'.repeat(64), check_kind: 'iteration', dimension: 'sort-direction', value: 'Descending', fixture_name: 'Sort Fixture' },
    { ...f.coverageManifest.checks[1], check_kind: 'iteration', dimension: null, value: null, status_kind: 'conditional', fixture_name: 'Sort Fixture' }]
  const coverageManifest = freezeManifest({ ...f.coverageManifest, execution_units: units, checks, expected_counts: { browser_units: 2, checks: 3 } })
  const entries = checks.map((c, i) => ({ unit_id: c.unit_id, check_id: c.check_id,
    text: i === 0 ? 'Open Sort; the Sort panel appears.' : i === 1 ? 'Open Sort Fixture and choose Descending; the Sort panel appears with Descending selected.' : 'In the secondary consumption view, open Sort Fixture; the Sort panel appears with the saved state unchanged.',
    source_refs: [{ scenario_id: 'scenario-01', step_index: 0 }] }))
  const checkpointPresentation = createCheckpointPresentation({ manifest: coverageManifest, ...f, entries })
  const context = { ...f, coverageManifest, checkpointPresentation }
  await writeFile(join(f.runDir, 'coverage_execution_manifest.json'), JSON.stringify(coverageManifest))
  const wave = await captureWave(dispatchV2PlannerWave(await loadState(f.runDir), { runDir: f.runDir }))
  expect(wave.requests[0].dispatch.args.task).toContain('Descending')
  const packets = buildDescriptionPackets(context)
  for (const r of wave.requests) await writeFile(r.dispatch.args.output_file, JSON.stringify(draftFor(context, packets.find((p) => p.id === r.packet_id))))
  await captureWave(dispatchV2PlannerWave(await loadState(f.runDir), { runDir: f.runDir }))
  const { readProgress } = await import('../../lib/progress-tracking/progressRepository.mjs')
  const progress = await readProgress(f.runDir)
  expect(progress.checkpointPresentation.entries.map((e) => e.check_id)).toEqual(checks.map((c) => c.check_id))
  for (const c of checks) expect(progress.assembledText).not.toContain(c.check_id)
  expect(progress.assembledText).not.toContain('null = null')
})
it('complete descriptions over the real atomic scaffold ceiling fail before canonical initialization', async () => {
  const f = await authoringFixture(); roots.push(f.runDir)
  const wave = await captureWave(dispatchV2PlannerWave(f.state, { runDir: f.runDir }))
  const packets = buildDescriptionPackets(f)
  for (const r of wave.requests) {
    const draft = draftFor(f, packets.find((p) => p.id === r.packet_id))
    await writeFile(r.dispatch.args.output_file, JSON.stringify({ ...draft, entries: draft.entries.map((e, i) => i ? e : { ...e, text: `Open Sort; Sort appears. ${'visible; '.repeat(4200)}`.trim() }) }))
  }
  await expect(dispatchV2PlannerWave(await loadState(f.runDir), { runDir: f.runDir })).rejects.toMatchObject({ code: 'PROGRESS_UNIT_TOO_LARGE' })
  await expect(access(join(f.runDir, 'test_progress'))).rejects.toThrow()
})
