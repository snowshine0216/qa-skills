import { afterEach, expect, it } from 'vitest'
import { setup, sync, hold, save, saved, assertCurrent, independent, correction, status,
  detail, value, reason, edit, submit, post, waitFor, refresh, durable, intake } from './record-correction-order-fixture.mjs'
const cleanup = []
afterEach(async () => { for (const close of cleanup.splice(0).reverse()) await close() })

it.each(['success', 'clear', 'newer-draft', 'value-only'])('retains whole newer record after held %s acknowledgement', async mode => {
  const ui = await setup(cleanup)
  if (mode === 'clear') { await save(ui); await saved(ui) }
  const gate = hold(ui); cleanup.push(async () => gate.release())
  await save(ui, mode === 'clear' ? 'clear' : 'correct'); await gate.ready()
  expect(gate.captures[0].status).toBe(200)
  expect(gate.captures[0].data.revision).toBe(mode === 'clear' ? 3 : 2)
  await sync(ui, 'C', mode === 'clear' ? 4 : 3)
  if (mode === 'newer-draft' || mode === 'value-only') edit(ui.dom, 'ai-verify-failed', mode === 'value-only' ? '' : 'newer draft')
  gate.release(); await saved(ui, mode === 'clear' ? 'clear' : 'correct')
  await assertCurrent(ui, mode === 'clear' ? 4 : 3, mode === 'clear')
  expect(status(ui)).toContain(`durable revision ${mode === 'clear' ? 3 : 2}. Showing newer revision ${mode === 'clear' ? 4 : 3}.`)
  expect(reason(ui)).toBe(mode === 'newer-draft' ? 'newer draft' : '')
  expect(value(ui)).toBe(mode === 'clear' ? 'ai-verify-blocked' : mode === 'success' ? 'ai-verify-pass' : 'ai-verify-failed')
  if (mode.includes('draft') || mode === 'value-only') expect(status(ui)).toContain('Newer draft retained')
})

it('settles exact lost-response replay without rollback, then captures a fresh deliberate correction', async () => {
  const ui = await setup(cleanup); ui.fault.lose = 1
  await save(ui); await waitFor(() => status(ui).includes('COMMITTED_RESPONSE_LOST'))
  await sync(ui, 'C', 3); submit(ui.dom); await saved(ui)
  await assertCurrent(ui, 3)
  const posts = () => ui.calls.filter(call => call.path === correction)
  expect(posts()[1].body).toEqual(posts()[0].body)
  expect((await durable(ui)).history).toHaveLength(1)
  expect(status(ui)).toContain('durable revision 2. Showing newer revision 3.')
  edit(ui.dom, 'ai-verify-failed', 'deliberate new correction'); submit(ui.dom)
  await waitFor(() => detail(ui).includes('revision 4'))
  expect(posts()[2].body.mutationId).not.toBe(posts()[0].body.mutationId)
  expect(posts()[2].body.expectedRevision).toBe(3)
})

it.each(['GET-first', '409-first'])('arbitrates real 409/current and fresh GET in %s order without rebasing', async order => {
  const ui = await setup(cleanup); await independent(ui)
  const write = hold(ui); cleanup.push(async () => write.release())
  edit(ui.dom, 'ai-verify-failed', 'stale attempted correction'); submit(ui.dom); await write.ready()
  expect(write.captures[0].status).toBe(409)
  expect(write.captures[0].data.current.revision).toBe(2)
  let read
  if (order === 'GET-first') await sync(ui, 'C', 3)
  else {
    await intake(ui, 'C', 'source-C')
    read = hold(ui, '/api/records'); cleanup.push(async () => read.release())
    refresh(ui); await read.ready()
  }
  write.release(); await waitFor(() => status(ui).includes('STALE_REVISION'))
  if (read) { read.release(); await waitFor(() => detail(ui).includes('revision 3')) }
  await assertCurrent(ui, 3)
  expect(reason(ui)).toBe('stale attempted correction'); expect(value(ui)).toBe('ai-verify-failed')
  submit(ui.dom); await waitFor(() => ui.calls.filter(call => call.path === correction).length === 2)
  await waitFor(() => status(ui).includes('STALE_REVISION'))
  const bodies = ui.calls.filter(call => call.path === correction).map(call => call.body)
  expect(bodies[1]).toEqual(bodies[0]); expect(bodies[1].expectedRevision).toBe(1)
})

it.each(['clean', 'value-only', 'pending-failure'])('fresh GET after completed clear preserves %s editor semantics', async mode => {
  const ui = await setup(cleanup); await save(ui); await saved(ui)
  await save(ui, 'clear'); await saved(ui, 'clear')
  expect(value(ui)).toBe('ai-verify-failed')
  expect(status(ui)).toBe('Cleared at durable revision 3.')
  if (mode !== 'clean') edit(ui.dom, 'ai-verify-pass', mode === 'value-only' ? '' : 'retryable')
  if (mode === 'pending-failure') {
    const actual = ui.dom.window.fetch; let once = true; const bodies = []
    ui.dom.window.fetch = (path, options) => {
      if (path === correction) bodies.push(JSON.parse(options.body))
      if (path === correction && once) { once = false; return Promise.reject(new Error('BEFORE_COMMIT_FAILURE')) }
      return actual(path, options)
    }
    submit(ui.dom); await waitFor(() => status(ui).includes('BEFORE_COMMIT_FAILURE'))
    expect((await durable(ui)).revision).toBe(3)
    await sync(ui, 'C', 4); submit(ui.dom)
    await waitFor(() => status(ui).includes('STALE_REVISION'))
    expect(bodies[1]).toEqual(bodies[0]); expect(bodies[1].expectedRevision).toBe(3)
    expect(value(ui)).toBe('ai-verify-pass'); expect(reason(ui)).toBe('retryable')
    return
  }
  await sync(ui, 'C', 4)
  expect(value(ui)).toBe(mode === 'clean' ? 'ai-verify-blocked' : 'ai-verify-pass')
  expect(reason(ui)).toBe(mode === 'pending-failure' ? 'retryable' : '')
  if (mode === 'pending-failure') expect(status(ui)).toContain('BEFORE_COMMIT_FAILURE')
})

it.each(['success', 'conflict', 'error'])('A %s completion preserves selected B editor and pending mutation', async mode => {
  const ui = await setup(cleanup); await intake(ui, 'B', 'add-B'); refresh(ui)
  await waitFor(() => ui.document.querySelectorAll('.record-choice').length === 2)
  if (mode === 'conflict') await independent(ui)
  const gate = hold(ui, correction, mode === 'error'); cleanup.push(async () => gate.release())
  await save(ui); await gate.ready()
  ui.document.querySelector('[data-record-id="jira%3A2"]').click()
  edit(ui.dom, 'ai-verify-blocked', 'B pending draft')
  const bGate = hold(ui, '/api/record-identities/v1-jira%3A2/corrections'); cleanup.push(async () => bGate.release())
  submit(ui.dom); await bGate.ready()
  gate.release()
  ui.document.querySelector('[data-record-id="jira%3A1"]').click()
  await waitFor(() => status(ui).includes(mode === 'success' ? 'Saved' : mode === 'conflict' ? 'STALE_REVISION' : 'BEFORE_COMMIT_TRANSPORT_FAILURE'))
  ui.document.querySelector('[data-record-id="jira%3A2"]').click()
  expect(reason(ui)).toBe('B pending draft'); expect(value(ui)).toBe('ai-verify-blocked')
  expect(ui.document.getElementById('correction-form').hasAttribute('aria-busy')).toBe(true)
  bGate.release(); await saved(ui)
  expect(ui.document.querySelector('.record-choice.selected span').textContent).toBe('SYN-2')
  expect(value(ui)).toBe('ai-verify-blocked'); expect(reason(ui)).toBe('')
  ui.document.querySelector('[data-record-id="jira%3A1"]').click()
  await waitFor(() => status(ui).includes(mode === 'success' ? 'Saved' : mode === 'conflict' ? 'STALE_REVISION' : 'BEFORE_COMMIT_TRANSPORT_FAILURE'))
})

it('a completed clean success follows a higher whole GET snapshot and an equal GET is idempotent', async () => {
  const ui = await setup(cleanup); await save(ui); await saved(ui)
  await independent(ui, { expectedRevision: 2, mutationId: 'newer', value: 'ai-verify-blocked' })
  refresh(ui); await waitFor(() => detail(ui).includes('revision 3'))
  expect(value(ui)).toBe('ai-verify-blocked'); expect(reason(ui)).toBe('')
  const before = detail(ui); refresh(ui); await waitFor(() => status(ui).includes('Saved'))
  expect(detail(ui)).toBe(before)
})

it('equal and lower real replay/list snapshots cannot undo a higher known whole record', async () => {
  const ui = await setup(cleanup)
  const old = hold(ui, '/api/records'); cleanup.push(async () => old.release())
  refresh(ui); await old.ready()
  await save(ui); await saved(ui); await sync(ui, 'C', 3)
  old.release(); refresh(ui)
  await waitFor(() => detail(ui).includes('revision 3'))
  await assertCurrent(ui, 3)
  const before = detail(ui); refresh(ui)
  await waitFor(() => status(ui).includes('Saved'))
  expect(detail(ui)).toBe(before)
})
