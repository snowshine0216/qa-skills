import { afterEach, expect, it } from 'vitest'
import { uncertainClear, retryClear, assertCleared, writes, clearButton, status, value, reason,
  edit, waitFor, refresh, submit, saved, durable, independent, detail, intake, hold, setup, save, sync, correction, obscureClearDelivery } from './record-ui-clear-retry-fixture.mjs'
import { selectKey } from './record-repair3-fixture.mjs'
const cleanup = []
afterEach(async () => { for (const close of cleanup.splice(0).reverse()) await close() })

it('public Clear exactly retries a lost clear3 after Sync4 without creating revision5', async () => {
  const ui = await uncertainClear(cleanup)
  expect(status(ui)).toContain('Draft kept; retry when ready')
  expect(writes(ui)).toHaveLength(2)
  const original = writes(ui)[1].body
  expect(original).toMatchObject({ action: 'clear', expectedRevision: 2, value: null, reason: 'clear reason' })
  await retryClear(ui)
  expect(writes(ui)[2].body).toEqual(original)
  await assertCleared(ui)
  expect(status(ui)).toBe('Cleared at durable revision 3. Showing newer revision 4.')
  expect(value(ui)).toBe('ai-verify-blocked'); expect(reason(ui)).toBe('')
  expect(clearButton(ui).disabled).toBe(true)
})

it('keeps the same public Clear retryable through another lost response without automatic POSTs', async () => {
  const ui = await uncertainClear(cleanup); const original = writes(ui)[1].body
  ui.fault.lose = 1
  expect(clearButton(ui).disabled).toBe(false); clearButton(ui).click()
  await waitFor(() => writes(ui).length === 3 && status(ui).includes('COMMITTED_RESPONSE_LOST'))
  expect(writes(ui)[2].body).toEqual(original)
  await assertCleared(ui)
  refresh(ui); await waitFor(() => status(ui).includes('COMMITTED_RESPONSE_LOST'))
  expect(writes(ui)).toHaveLength(3)
  await retryClear(ui)
  expect(writes(ui)[3].body).toEqual(original)
  await assertCleared(ui)
})

it.each(['newer reason', ''])('replays captured Clear while preserving newer text with reason %j', async newerReason => {
  const ui = await uncertainClear(cleanup); const original = writes(ui)[1].body
  edit(ui.dom, 'ai-verify-failed', newerReason)
  await retryClear(ui)
  expect(writes(ui)[2].body).toEqual(original)
  expect(value(ui)).toBe('ai-verify-failed'); expect(reason(ui)).toBe(newerReason)
  expect(status(ui)).toContain('Newer draft retained')
  await assertCleared(ui)
  edit(ui.dom, value(ui), 'deliberate new save'); submit(ui.dom); await saved(ui)
  expect(writes(ui)[3].body).toMatchObject({ action: 'correct', expectedRevision: 4, value: 'ai-verify-failed' })
  expect(writes(ui)[3].body.mutationId).not.toBe(original.mutationId)
  expect((await durable(ui)).revision).toBe(5)
})

it('deliberate Save supersedes uncertain Clear with a fresh correct command, whose own retry stays exact', async () => {
  const ui = await uncertainClear(cleanup); const original = writes(ui)[1].body
  ui.fault.lose = 1; submit(ui.dom)
  await waitFor(() => writes(ui).length === 3 && status(ui).includes('COMMITTED_RESPONSE_LOST'))
  const correction = writes(ui)[2].body
  expect(correction).toMatchObject({ action: 'correct', value: 'ai-verify-pass', reason: 'clear reason', expectedRevision: 4 })
  expect(correction.mutationId).not.toBe(original.mutationId)
  submit(ui.dom); await saved(ui)
  expect(writes(ui)[3].body).toEqual(correction)
  expect((await durable(ui)).revision).toBe(5)
  expect((await durable(ui)).history.map(row => row.action)).toEqual(['correct', 'clear', 'correct'])
  expect(status(ui)).toBe('Saved at durable revision 5.')
})

it('old Clear replay cannot remove a newer independent correction; fresh Clear requires reason and revision4', async () => {
  const ui = await uncertainClear(cleanup, { refresh: false }); const original = writes(ui)[1].body
  await independent(ui, { expectedRevision: 3, mutationId: 'independent4' })
  refresh(ui); await waitFor(() => detail(ui).includes('revision 4'))
  await retryClear(ui)
  expect(writes(ui)[2].body).toEqual(original)
  const current = await durable(ui)
  expect(current.revision).toBe(4); expect(current.effectiveValue).toBe('ai-verify-pass')
  expect(current.history.map(row => [row.action, row.revision])).toEqual([['correct', 2], ['clear', 3], ['correct', 4]])
  expect(detail(ui)).toContain('independent correction')
  expect(clearButton(ui).disabled).toBe(false)
  clearButton(ui).click()
  expect(status(ui)).toContain('A reason is required')
  expect(ui.document.activeElement.id).toBe('correction-reason'); expect(writes(ui)).toHaveLength(3)
  edit(ui.dom, value(ui), 'fresh clear4'); await retryClear(ui)
  expect(writes(ui)[3].body).toMatchObject({ action: 'clear', expectedRevision: 4, reason: 'fresh clear4' })
  expect(writes(ui)[3].body.mutationId).not.toBe(original.mutationId)
  expect((await durable(ui)).revision).toBe(5)
  expect(clearButton(ui).disabled).toBe(true)
})

it('A pending retry does not enable B or disturb B draft and busy command when A settles', async () => {
  const ui = await uncertainClear(cleanup)
  await intake(ui, 'B', 'add-B'); refresh(ui)
  await waitFor(() => ui.document.querySelectorAll('.record-choice').length === 2)
  const gate = hold(ui); cleanup.push(async () => gate.release())
  clearButton(ui).click(); await gate.ready()
  expect(clearButton(ui).disabled).toBe(true)
  selectKey(ui.dom, 'SYN-2'); expect(clearButton(ui).disabled).toBe(true)
  edit(ui.dom, 'ai-verify-blocked', 'B draft')
  const bGate = hold(ui, '/api/record-identities/v1-jira%3A2/corrections'); cleanup.push(async () => bGate.release())
  submit(ui.dom); await bGate.ready(); gate.release()
  await waitFor(() => !ui.document.querySelector('[data-record-id="jira%3A1"]').disabled)
  expect(value(ui)).toBe('ai-verify-blocked'); expect(reason(ui)).toBe('B draft')
  expect(ui.document.getElementById('correction-form').hasAttribute('aria-busy')).toBe(true)
  bGate.release(); await saved(ui)
  expect(ui.document.querySelector('.record-choice.selected span').textContent).toBe('SYN-2')
  selectKey(ui.dom, 'SYN-1'); await saved(ui, 'clear')
  expect(clearButton(ui).disabled).toBe(true)
})

it.each(['no-refresh', 'stale-after-sync'])('before-commit failed Clear retains exact retry in %s case', async mode => {
  const ui = await setup(cleanup); expect(clearButton(ui).disabled).toBe(true)
  await save(ui); await saved(ui)
  const actual = ui.dom.window.fetch; const bodies = []; let fail = true
  ui.dom.window.fetch = (path, options) => {
    if (path === correction) {
      bodies.push(JSON.parse(options.body))
      if (fail) { fail = false; return Promise.reject(new Error('BEFORE_COMMIT_CLEAR_FAILURE')) }
    }
    return actual(path, options)
  }
  await save(ui, 'clear'); await waitFor(() => status(ui).includes('BEFORE_COMMIT_CLEAR_FAILURE'))
  expect((await durable(ui)).revision).toBe(2)
  if (mode === 'stale-after-sync') await sync(ui, 'C', 3)
  edit(ui.dom, 'ai-verify-failed', '')
  clearButton(ui).click()
  await waitFor(() => bodies.length === 2)
  if (mode === 'no-refresh') {
    await saved(ui, 'clear'); expect((await durable(ui)).revision).toBe(3)
    expect(value(ui)).toBe('ai-verify-failed'); expect(status(ui)).toContain('Newer draft retained')
  } else {
    await waitFor(() => status(ui).includes('STALE_REVISION'))
    expect((await durable(ui)).revision).toBe(3)
    clearButton(ui).click()
    expect(bodies).toHaveLength(2); expect(status(ui)).toContain('A reason is required')
    expect(ui.document.activeElement.id).toBe('correction-reason')
    edit(ui.dom, value(ui), 'new reason after rejection'); await retryClear(ui)
    expect(bodies[2].expectedRevision).toBe(3); expect(bodies[2].mutationId).not.toBe(bodies[0].mutationId)
    expect((await durable(ui)).revision).toBe(4)
  }
  expect(bodies[1]).toEqual(bodies[0]); expect(bodies[1].expectedRevision).toBe(2)
})

it('known-rejected stale Clear keeps unchanged, value-only and trim-only retries exact, then accepts a semantic reason as fresh', async () => {
  const ui = await setup(cleanup); await save(ui); await saved(ui)
  await independent(ui, { expectedRevision: 2, mutationId: 'correction3' })
  await save(ui, 'clear'); await waitFor(() => status(ui).includes('STALE_REVISION'))
  const original = writes(ui)[1].body
  expect(writes(ui)[1].status).toBe(409); expect(original.expectedRevision).toBe(2)
  for (const [value, reason] of [['ai-verify-pass', 'clear reason'], ['ai-verify-failed', 'clear reason'], ['ai-verify-failed', '  clear reason  ']]) {
    const count = writes(ui).length
    edit(ui.dom, value, reason); clearButton(ui).click()
    await waitFor(() => writes(ui).length === count + 1 && status(ui).includes('STALE_REVISION'))
    expect(writes(ui).at(-1).body).toEqual(original)
  }
  expect((await durable(ui)).revision).toBe(3); expect((await durable(ui)).history).toHaveLength(2)
  edit(ui.dom, 'ai-verify-failed', 'deliberate fresh clear'); clearButton(ui).click()
  await waitFor(() => writes(ui).length === 6 && !ui.document.getElementById('correction-form').hasAttribute('aria-busy'))
  expect(writes(ui).at(-1).body).toMatchObject({ action: 'clear', value: null, reason: 'deliberate fresh clear', expectedRevision: 3 })
  expect(writes(ui).at(-1).body.mutationId).not.toBe(original.mutationId)
  await saved(ui, 'clear')
  const current = await durable(ui)
  expect(current.revision).toBe(4); expect(current.history.map(row => row.revision)).toEqual([2, 3, 4])
  expect(value(ui)).toBe(current.rawValue); expect(reason(ui)).toBe(''); expect(clearButton(ui).disabled).toBe(true)
})

it('actual invalid reason400 permits a valid changed reason to become a fresh Clear', async () => {
  const ui = await setup(cleanup); await save(ui); await saved(ui)
  const before = await durable(ui)
  edit(ui.dom, 'ai-verify-pass', 'invalid\u0000reason'); clearButton(ui).click()
  await waitFor(() => status(ui).includes('INVALID_REASON'))
  const original = writes(ui)[1].body
  expect(writes(ui)[1].status).toBe(400); expect(await durable(ui)).toEqual(before)
  edit(ui.dom, 'ai-verify-pass', 'valid clear reason'); clearButton(ui).click()
  await waitFor(() => writes(ui).length === 3 && !ui.document.getElementById('correction-form').hasAttribute('aria-busy'))
  expect(writes(ui)[2].body).toMatchObject({ action: 'clear', expectedRevision: 2, reason: 'valid clear reason', value: null })
  expect(writes(ui)[2].body.mutationId).not.toBe(original.mutationId)
  await saved(ui, 'clear')
  expect((await durable(ui)).revision).toBe(3); expect((await durable(ui)).history).toHaveLength(2)
})

it.each(['transport', 'json', '503', 'unknown400', 'mismatched409'])('uncertain %s Clear delivery keeps captured identity after changed editor and Sync', async outcome => {
  const ui = await setup(cleanup); await save(ui); await saved(ui)
  const receipts = obscureClearDelivery(ui, outcome)
  await save(ui, 'clear'); await waitFor(() => status(ui).startsWith('Save failed'))
  const original = writes(ui)[1].body
  expect(receipts[0]).toMatchObject({ status: 200, receipt: { revision: 3 } })
  await sync(ui, 'C', 4)
  edit(ui.dom, 'ai-verify-failed', outcome === 'json' ? '' : 'new semantic reason')
  await retryClear(ui)
  expect(writes(ui)[2].body).toEqual(original)
  expect(status(ui)).toContain('Newer draft retained'); await assertCleared(ui)
})

it('a known rejection is reset on dispatch before a later unknown failure', async () => {
  const ui = await setup(cleanup); await save(ui); await saved(ui)
  await independent(ui, { expectedRevision: 2, mutationId: 'reset-correction3' })
  await save(ui, 'clear'); await waitFor(() => status(ui).includes('STALE_REVISION'))
  const original = writes(ui)[1].body; const actual = ui.dom.window.fetch; const attempted = []; let fail = true
  ui.dom.window.fetch = (path, options) => {
    if (path === correction) {
      attempted.push(JSON.parse(options.body))
      if (fail) { fail = false; return Promise.reject(new Error('UNKNOWN_RETRY_DELIVERY')) }
    }
    return actual(path, options)
  }
  clearButton(ui).click(); await waitFor(() => status(ui).includes('UNKNOWN_RETRY_DELIVERY'))
  edit(ui.dom, 'ai-verify-failed', 'different reason after unknown result'); clearButton(ui).click()
  await waitFor(() => attempted.length === 2 && status(ui).includes('STALE_REVISION'))
  expect(attempted).toEqual([original, original]); expect((await durable(ui)).revision).toBe(3)
  await retryClear(ui)
  expect(writes(ui).at(-1).body.reason).toBe('different reason after unknown result')
  expect(writes(ui).at(-1).body.expectedRevision).toBe(3); expect((await durable(ui)).revision).toBe(4)
})

it('late rejection of A cannot make B uncertain Clear fresh after a semantic reason edit', async () => {
  const ui = await setup(cleanup); await save(ui); await saved(ui)
  await intake(ui, 'B', 'outcome-B'); refresh(ui)
  await waitFor(() => ui.document.querySelectorAll('.record-choice').length === 2)
  await independent(ui, { expectedRevision: 2, mutationId: 'outcome-A3' })
  const gate = hold(ui); cleanup.push(async () => gate.release())
  await save(ui, 'clear'); await gate.ready(); expect(gate.captures[0].status).toBe(409)
  selectKey(ui.dom, 'SYN-2'); await save(ui); await saved(ui)
  ui.fault.lose = 1; await save(ui, 'clear'); await waitFor(() => status(ui).includes('COMMITTED_RESPONSE_LOST'))
  const bOriginal = writes(ui).at(-1).body
  edit(ui.dom, 'ai-verify-blocked', 'B newer draft')
  gate.release(); selectKey(ui.dom, 'SYN-1'); await waitFor(() => status(ui).includes('STALE_REVISION'))
  selectKey(ui.dom, 'SYN-2'); expect(reason(ui)).toBe('B newer draft')
  await retryClear(ui); expect(writes(ui).at(-1).body).toEqual(bOriginal)
  expect(status(ui)).toContain('Newer draft retained'); expect(reason(ui)).toBe('B newer draft')
})
