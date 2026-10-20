import { it, expect } from 'vitest'
import { mkdtemp, rm, readFile, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { proseFixture } from './proseLifecycle.fixtures.mjs'
import { initializeProgressStore, mutateProgressUnit, checkoutProgressShard, promoteProgressShard } from '../../lib/progress-tracking/progressStore.mjs'
import { readProgress } from '../../lib/progress-tracking/progressRepository.mjs'
import { parseTestProgress } from '../../lib/progress-tracking/parseTestProgress.mjs'
import { updateCheckBoxById } from '../../lib/progress-tracking/progressMdWriter.mjs'
import { renderUnitScaffold } from '../../lib/test-plan/progressScaffold.mjs'
const duplicate = (text, row, between = '') => text.replace('**Checks:**', `**Checks:**\n- [ ] ${row}\n${between}\n**Checks:**`)
const rejection = /CHECKPOINT_CHECKS_SECTION_DUPLICATE/

it.each(['unknown', 'identical'])('independent parser and glyph writer reject %s rows hidden in duplicate sections', (kind) => {
  const ctx = proseFixture(), check = ctx.coverageManifest.checks[0]
  const unit = ctx.coverageManifest.execution_units[0]
  const original = renderUnitScaffold(unit, ctx.coverageManifest, ctx)
  const row = kind === 'unknown' ? 'Unapproved instruction and result.' : ctx.checkpointPresentation.entries[0].text
  for (const between of ['', '**Notes:**\nPlanner note.']) {
    const malformed = duplicate(original, row, between)
    expect(() => parseTestProgress(malformed, ctx)).toThrow(rejection)
    expect(() => updateCheckBoxById(malformed, check.check_id, 'pass', { ...ctx, unitId: unit.id })).toThrow(rejection)
  }
})
it.each(['unknown', 'identical'])('public store rejects %s duplicate sections at planner mutation and promotion', async (kind) => {
  const dir = await mkdtemp(join(tmpdir(), 't4-duplicate-sections-'))
  try {
    const ctx = proseFixture(), progress = await initializeProgressStore(dir, ctx)
    const unitId = ctx.coverageManifest.execution_units[0].id
    const row = kind === 'unknown' ? 'Unapproved instruction and result.' : ctx.checkpointPresentation.entries[0].text
    const path = join(dir, 'test_progress/shards', progress.shards[0].file)
    const original = await readFile(path, 'utf8')
    await expect(mutateProgressUnit(dir, unitId, 'planner', text => duplicate(text, row), ctx)).rejects.toThrow(rejection)
    const checkout = await checkoutProgressShard(dir, progress.shards[0].id, { actor: 'planner', allowedUnitIds: [unitId] }, ctx)
    const staged = duplicate(await readFile(checkout.stagingPath, 'utf8'), row)
    await writeFile(checkout.stagingPath, staged)
    await expect(promoteProgressShard(dir, checkout, ctx)).rejects.toThrow(rejection)
    expect(await readFile(checkout.stagingPath, 'utf8')).toBe(staged)
    expect(await readFile(path, 'utf8')).toBe(original)
    await writeFile(path, duplicate(original, row))
    await expect(readProgress(dir, ctx)).rejects.toThrow(rejection)
    const check = ctx.coverageManifest.checks[0]
    await expect(mutateProgressUnit(dir, unitId, 'runtime', text => updateCheckBoxById(text, check.check_id, 'pass', { ...ctx, unitId }), ctx)).rejects.toThrow(rejection)
  } finally { await rm(dir, { recursive: true, force: true }) }
})
it('retains single-section fragments, unit anchors, Setup/Notes and identical prose in different units', () => {
  const ctx = proseFixture(), check = ctx.coverageManifest.checks[1]
  const text = ctx.coverageManifest.execution_units.map(unit => (renderUnitScaffold(unit, ctx.coverageManifest, ctx) + '**Notes:**\nKeep this planner note.\n')).join('\n')
  const changed = updateCheckBoxById(text, check.check_id, 'pass', { ...ctx, unitId: check.unit_id })
  expect(parseTestProgress(changed, ctx).scenarios.map(s => s.checks[0].status)).toEqual(['pending', 'pass'])
  expect(changed).toContain('**Setup:**')
  expect(changed).toContain('**Notes:**')
  expect(changed.match(/<!-- unit: /g)).toHaveLength(2)
})
it('retains historical legacy last-section parsing without prose context', () => {
  const text = '<!-- coverage_contract_version: 2 -->\n### scenario-01--Library--view — Legacy\n**Status:** ⏳ Pending\n**Checks:**\n- [x] `old`\n**Checks:**\n- [ ] `current`\n'
  expect(parseTestProgress(text).scenarios[0].checks).toEqual([{ check_id: 'current', status: 'pending', done: false }])
})
