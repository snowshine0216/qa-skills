import { it, expect } from 'vitest'
import { rmSync } from 'node:fs'
import * as operations from '../../risk/workflow.mjs'
import { setup, request, source, progress, concern, accept, recordedAt } from './fixtures.mjs'
it('an event after its source as-of cannot reset the clock even when reviewed', async () => {
  const { root, store } = setup()
  try {
    const p = await operations.recordProgress(request('progress-9', progress(), {
      source: source(progress(), '2026-09-30T10:00:00+08:00') }), { store })
    await accept(p, store)
    const c = await operations.recordConcern(request('concern-9', concern()), { store })
    await accept(c, store)
    expect((await operations.projectRisk('concern-9', { store, now: recordedAt })).aging.state).toBe('unknown')
  } finally { rmSync(root, { recursive: true, force: true }) }
})
