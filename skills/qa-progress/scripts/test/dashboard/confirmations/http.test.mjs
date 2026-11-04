import { expect, it } from 'vitest'
import { startServer } from '../../../lib/dashboard/server.mjs'
import { scenario } from '../pr-measures/fixtures/cross-kind-admission.mjs'

// M4: confirming a merged PR from the queue is a local metrics.sqlite write; the PR KPI and the queue count follow it.
const PR5 = 'pr:["mstr-kiai/web-dossier",5]'
const value = { kind: 'ai-fix', humanAssisted: true, tcsFixedCount: 2, tcsNotFixedCount: 0 }
async function withServer(run) {
  await scenario(async context => {
    await context.sync('first')
    const running = await startServer({ root: context.root, appDbPath: context.dbPath, port: 0, sync: { rtt: null } })
    try { await run({ ...context, running }) } finally { await new Promise(resolve => running.server.close(resolve)) }
  })
}
const calendar = async running => (await fetch(`${running.url}/api/calendar?start=2026-10-30&end=2026-10-30`)).json()
const post = (running, body, origin = running.url) => fetch(`${running.url}/api/pr-confirmations`, { method: 'POST',
  headers: { 'content-type': 'application/json', origin }, body: JSON.stringify(body) })
const prGroup = body => body.queue.groups.find(group => group.kind === 'pr-confirmation')

it('lists the unconfirmed PR, saves the owner answer, and updates confirmation coverage and the queue', async () => {
  await withServer(async ({ running, ledgerBefore, ledgerNow }) => {
    const before = await calendar(running)
    expect(before.pr.span.confirmationCoverage).toMatchObject({ k: 4, n: 5 })
    const item = prGroup(before).items.find(entry => entry.id === PR5)
    expect(item.action.type).toBe('confirm')
    const { type, suggested, ...target } = item.action
    const saved = await post(running, { ...target, value, expectedRevision: 0, mutationId: 'confirm-5' })
    expect(saved.status).toBe(200)
    expect(await saved.json()).toMatchObject({ number: 5, revision: 1, value })
    const after = await calendar(running)
    expect(after.pr.span.confirmationCoverage).toMatchObject({ k: 5, n: 5 })
    expect(after.pr.span.aiFix.count).toBe(before.pr.span.aiFix.count + 1)
    expect(prGroup(after)).toBeUndefined()
    expect(after.queue.total).toBe(before.queue.total - 1)
    expect(after.pr.details.find(entry => entry.recordId === PR5).confirmation).toMatchObject({ state: 'confirmed', source: 'dashboard' })
    expect(ledgerNow()).toEqual(ledgerBefore)
    const listed = await (await fetch(`${running.url}/api/pr-confirmations`)).json()
    expect(listed.confirmations).toHaveLength(1)
  })
})

it('refuses an answer for facts that are not the PR’s current facts, a foreign origin and a non-PR record', async () => {
  await withServer(async ({ running }) => {
    const { type, suggested, ...target } = prGroup(await calendar(running)).items.find(entry => entry.id === PR5).action
    const stale = await post(running, { ...target, factsDigest: 'b'.repeat(64), value, mutationId: 'stale' })
    expect(stale.status).toBe(409)
    expect(await stale.json()).toMatchObject({ error: 'STALE_FACTS' })
    expect((await post(running, { ...target, value, mutationId: 'x' }, 'http://evil.example')).status).toBe(403)
    const missing = await post(running, { ...target, recordId: 'pr:["mstr-kiai/web-dossier",999]', value, mutationId: 'y' })
    expect(missing.status).toBe(404)
    const invalid = await post(running, { ...target, value: { ...value, kind: 'unknown' }, mutationId: 'z' })
    expect(await invalid.json()).toEqual({ error: 'INVALID_PR_ANSWER' })
    expect((await calendar(running)).pr.span.confirmationCoverage).toMatchObject({ k: 4, n: 5 })
  })
})
