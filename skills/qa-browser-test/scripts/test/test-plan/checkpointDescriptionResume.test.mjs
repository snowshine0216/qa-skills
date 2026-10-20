import { it, expect, afterEach } from 'vitest'
import { access, mkdir, rm, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { runCheckpointDescriptionStage } from '../../lib/test-plan/checkpointDescriptionStage.mjs'
import { buildDescriptionPackets } from '../../lib/test-plan/checkpointDescriptionContext.mjs'
import { loadState } from '../../lib/run-context/workflowState.mjs'
import { readEvents } from '../../lib/unit-commit/eventsLogger.mjs'
import { authoringFixture, captureWave, draftFor } from './checkpointAuthoring.fixtures.mjs'

const roots = []
afterEach(async () => { await Promise.all(roots.splice(0).map((root) => rm(root, { recursive: true, force: true }))) })

async function dispatchedFixture() {
  const fixture = await authoringFixture()
  roots.push(fixture.runDir)
  const wave = await captureWave(runCheckpointDescriptionStage(fixture.state, { runDir: fixture.runDir }))
  const request = wave.requests[0]
  const packet = buildDescriptionPackets(fixture).find((entry) => entry.id === request.packet_id)
  return { ...fixture, request, draft: draftFor(fixture, packet) }
}

async function resume(fixture, extra = {}) {
  return runCheckpointDescriptionStage(await loadState(fixture.runDir), { runDir: fixture.runDir }, extra)
}

it('a JSON-valid staged draft cannot hide a programming error in validation context', async () => {
  const fixture = await dispatchedFixture()
  await writeFile(fixture.request.dispatch.args.output_file, JSON.stringify(fixture.draft))
  // baseEntries is an internal array contract; a malformed caller context is not a planner retry.
  await expect(resume(fixture, { baseEntries: {} })).rejects.toBeInstanceOf(TypeError)
  expect((await readEvents(fixture.runDir)).filter((event) => event.kind === 'checkpoint_description_dispatched')).toHaveLength(1)
})

it('an unexpected draft read error surfaces without consuming another planner attempt', async () => {
  const fixture = await dispatchedFixture()
  await mkdir(fixture.request.dispatch.args.output_file)
  await expect(resume(fixture)).rejects.toMatchObject({ code: 'EISDIR' })
  expect((await readEvents(fixture.runDir)).filter((event) => event.kind === 'checkpoint_description_dispatched')).toHaveLength(1)
})

it.each([
  ['malformed JSON', () => '{unfinished'],
  ['structurally invalid candidate', (draft) => JSON.stringify({ ...draft,
    entries: draft.entries.map((entry) => ({ ...entry, source_refs: [] })) })],
])('%s retries exactly three times without publishing canonical progress', async (_label, invalidBytes) => {
  const fixture = await dispatchedFixture()
  await writeFile(fixture.request.dispatch.args.output_file, invalidBytes(fixture.draft))
  for (const attempt of [2, 3]) {
    const wave = await captureWave(resume(fixture))
    expect(wave.requests[0].packet_id).toBe(fixture.request.packet_id)
    expect(wave.requests[0].attempt).toBe(attempt)
  }
  await expect(resume(fixture)).rejects.toThrow(/failed after 3 planner attempts/)
  const events = await readEvents(fixture.runDir)
  expect(events.filter((event) => event.kind === 'checkpoint_description_dispatched').map((event) => event.attempt)).toEqual([1, 2, 3])
  await expect(access(join(fixture.runDir, 'test_progress'))).rejects.toMatchObject({ code: 'ENOENT' })
})
