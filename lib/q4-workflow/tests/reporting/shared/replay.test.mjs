import { test, expect } from 'vitest'
import { runWeeklyAlignment, continueWeeklyAlignment } from '../../../reporting/weekly/workflow.mjs'
import { draftFixture } from './fixtures/draft.mjs'
import { request } from '../weekly/fixtures/accepted-preview.mjs'

test('exact preparation and supplied authoring replay retain one report history and changed payload under the same key conflicts', async () => {
  const f = await draftFixture()
  try {
    const before = await f.store.read(f.draft.id)
    const prepared = await runWeeklyAlignment(request(f.inventoryRef), { store: f.store })
    expect(prepared).toMatchObject({ exitCode: 0, save: { replay: true } })
    const adopted = await continueWeeklyAlignment(f.adoption, { store: f.store })
    expect(adopted).toMatchObject({ exitCode: 0, save: { replay: true } })
    expect((await f.store.read(f.draft.id)).history).toHaveLength(before.history.length)
    expect(await continueWeeklyAlignment({ ...f.adoption, actor: 'changed-actor' }, { store: f.store }))
      .toMatchObject({ exitCode: 1, error: 'SOURCE_CONFLICT' })
    expect(await runWeeklyAlignment({ ...request(f.inventoryRef), actor: 'changed-actor' }, { store: f.store }))
      .toMatchObject({ exitCode: 1, error: 'SOURCE_CONFLICT' })
  } finally { f.cleanup() }
})
