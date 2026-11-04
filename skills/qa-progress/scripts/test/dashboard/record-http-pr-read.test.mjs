import { expect, it } from 'vitest'
import { startServer } from '../../lib/dashboard/server.mjs'
import { scenario } from './pr-measures/fixtures/cross-kind-admission.mjs'

const STATUS_KEYS = ['generation', 'readAt', 'reason', 'sourceId', 'state']

it('lists PR records with the read status only, not every sync run history per record', async () => {
  await scenario(async ({ root, dbPath, evidence, sync }) => {
    await sync('first')
    await sync('second')
    const stored = evidence().records.find(record => record.kind === 'pull-request')
    expect(stored.prRead.policyCandidates.length).toBeGreaterThan(1)
    const running = await startServer({ root, appDbPath: dbPath, port: 0, sync: { rtt: null } })
    try {
      const listed = (await (await fetch(`${running.url}/api/records`)).json()).records
      const prs = listed.filter(record => record.kind === 'pull-request')
      expect(prs.length).toBeGreaterThan(0)
      for (const record of prs) expect(Object.keys(record.prRead).sort()).toEqual(STATUS_KEYS)
      const { state, generation, readAt, sourceId, reason } = stored.prRead
      expect(prs.find(record => record.id === stored.id).prRead).toEqual({ state, generation, readAt, sourceId, reason })
    } finally { await new Promise(resolve => running.server.close(resolve)) }
  })
})
