import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { expect, it } from 'vitest'
import { createTriageServer } from '../../lib/http/server.mjs'
import { createSnapshotStore } from '../../lib/snapshot/store.mjs'
import { snapshotId } from '../../lib/snapshot/schema.mjs'
import { projection, row } from '../snapshot/fixtures.mjs'

it('serves both current scheduling kinds and pins their details through the legacy link after live data changes', async () => {
  const outputDir = await mkdtemp(join(tmpdir(), 'cdt-scheduling-'))
  let current = projection([
    row('BCDA-11816', { unscheduled: true, disposition: 'accepted',
      proposedQePOC: { accountId: 'qe-1', displayName: 'QE One' } }),
    row('BCDA-11812', { unscheduled: true, disposition: 'human_review_required' }),
  ])
  const snapshotStore = createSnapshotStore({ outputDir })
  const server = createTriageServer({ outputDir, snapshotStore, readProjection: async () => current })
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve))
  const base = `http://127.0.0.1:${server.address().port}`
  const read = (suffix = '') => fetch(`${base}/api/triage?view=human-review${suffix}`).then((r) => r.json())
  try {
    const view = await read()
    expect(view.totalCount).toBe(2)
    expect(view.title).toBe('Needs AI or human schedule')
    expect(view.rows.map((item) => item.schedulingKind)).toEqual(['human-review', 'ai-proposed'])
    current = projection([])
    expect(await read(`&snapshot=${view.snapshot.id}`)).toEqual(view)
    const snapshot = await snapshotStore.read(view.snapshot.id)
    const { id, ...body } = { ...snapshot, humanReview: snapshot.humanReview
      .map(({ schedulingKind, schedulingExplanation, ...item }) => item) }
    const legacy = { ...body, id: snapshotId(body) }
    await snapshotStore.write(legacy)
    expect(await read(`&snapshot=${legacy.id}`)).toMatchObject({ totalCount: 2, snapshot: { id: legacy.id } })
  } finally {
    await new Promise((resolve) => server.close(resolve))
    await rm(outputDir, { recursive: true, force: true })
  }
})
