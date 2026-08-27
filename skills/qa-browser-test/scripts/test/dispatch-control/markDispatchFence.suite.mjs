import { afterEach, describe, expect, it, vi } from 'vitest'
import { mkdtempSync, realpathSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { markUnitDispatched } from '../../lib/unit-commit/runStageMarkDispatched.mjs'
import { attemptResultPath } from '../../lib/unit-commit/unitContainer.mjs'
import { readEvents } from '../../lib/unit-commit/eventsLogger.mjs'

const dirs = []
afterEach(() => {
  for (const dir of dirs.splice(0)) rmSync(dir, { recursive: true, force: true })
})
const required = () => ({ termination_required: [{ status: 'termination_required',
  identity: { kind: 'scenario', unit_id: 'other-pool', generation: 1 } }] })

describe.each([
  ['scenario', 'qa-scenario-executor'],
  ['object', 'qa-object-creator'],
  ['standalone', 'qa-standalone-file-creator'],
])('globally fenced %s mark boundary', (label, subagent) => {
  it('does no cleanup, start, or spawn bookkeeping while termination is outstanding', async () => {
    const runDir = mkdtempSync(join(realpathSync(tmpdir()), 'mark-fence-'))
    dirs.push(runDir)
    const kind = label === 'scenario' ? 'scenario' : 'object'
    const unitId = `${label}-unit`
    const clearStagedScreenshots = vi.fn()

    await expect(markUnitDispatched({
      runDir, kind, unitId, subagent, attempt: 1,
      outputPath: label === 'standalone'
        ? join(runDir, 'test-data', unitId)
        : attemptResultPath(runDir, kind, unitId, 1),
      advanceDispatchFences: async () => required(), clearStagedScreenshots,
    })).rejects.toMatchObject({ code: 'TERMINATION_REQUIRED' })

    expect(clearStagedScreenshots).not.toHaveBeenCalled()
    expect(await readEvents(runDir)).toEqual([])
  })
})

it('does not let an unbound cached aggregate bypass a live global fence', async () => {
  const runDir = mkdtempSync(join(realpathSync(tmpdir()), 'mark-cache-fence-'))
  dirs.push(runDir)
  const advanceDispatchFences = vi.fn(async () => required())

  await expect(markUnitDispatched({
    runDir, kind: 'scenario', unitId: 'cached-unit', subagent: 'qa-scenario-executor',
    attempt: 1, outputPath: attemptResultPath(runDir, 'scenario', 'cached-unit', 1),
    aggregateDispatchOutcome: { termination_required: [] }, advanceDispatchFences,
  })).rejects.toMatchObject({ code: 'TERMINATION_REQUIRED' })

  expect(advanceDispatchFences).toHaveBeenCalledOnce()
  expect(await readEvents(runDir)).toEqual([])
})
