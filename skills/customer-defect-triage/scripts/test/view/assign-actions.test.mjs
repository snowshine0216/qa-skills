// @vitest-environment jsdom
import { readFileSync } from 'node:fs'
import { dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'
import {
  assignPayload, closeAssignChrome, createCommandId, guardAssignCancel, runAssignWhileBusy,
  setAssignDialogBusy, syncAssignSubmit,
} from '../../../static/assign-actions.mjs'
import { assignDialogHtml } from '../../../static/render-assign-modal.mjs'

const roster = [{ accountId: 'qe-a', displayName: 'Ada' }]
const operators = [{ accountId: 'op-1', displayName: 'Pat' }]

const mountAssignDialog = (values = {}) => {
  document.body.innerHTML = assignDialogHtml({
    operators,
    roster,
    actorId: 'op-1',
    selectedAccountId: 'qe-a',
    assignmentReason: 'capacity',
    assignmentNote: 'handoff',
    ...values,
  })
  return document.querySelector('#assign-dialog')
}

const control = (dialog, selector) => dialog.querySelector(selector)

describe('assign dialog busy state', () => {
  it('setAssignDialogBusy(true) locks the form and shows Commenting', () => {
    const dialog = mountAssignDialog()
    setAssignDialogBusy(dialog, true)
    expect(dialog.dataset.busy).toBe('true')
    expect(dialog.getAttribute('aria-busy')).toBe('true')
    expect(control(dialog, '[data-field="assign-actor"]').disabled).toBe(true)
    expect(control(dialog, '[data-field="assign-target"]').disabled).toBe(true)
    expect(control(dialog, '[data-field="assign-reason"]').disabled).toBe(true)
    expect(control(dialog, '[data-field="assign-note"]').disabled).toBe(true)
    expect(control(dialog, '[data-action="submit-assign"]').disabled).toBe(true)
    expect(control(dialog, '[data-action="submit-assign"]').textContent).toBe('Commenting')
    expect(control(dialog, '[data-action="close-assign"]').disabled).toBe(true)
  })

  it('setAssignDialogBusy(false) restores Assign & comment and syncs submit', () => {
    const dialog = mountAssignDialog()
    const submit = control(dialog, '[data-action="submit-assign"]')
    setAssignDialogBusy(dialog, true)
    setAssignDialogBusy(dialog, false)
    expect(dialog.dataset.busy).not.toBe('true')
    expect(dialog.getAttribute('aria-busy')).not.toBe('true')
    expect(submit.textContent).toBe('Assign & comment')
    expect(submit.disabled).toBe(false)
    expect(control(dialog, '[data-field="assign-note"]').disabled).toBe(false)
    expect(control(dialog, '[data-action="close-assign"]').disabled).toBe(false)
    control(dialog, '[data-field="assign-note"]').value = ''
    setAssignDialogBusy(dialog, true)
    setAssignDialogBusy(dialog, false)
    expect(submit.disabled).toBe(true)
  })

  it('syncAssignSubmit leaves submit disabled while busy even when fields are complete', () => {
    const dialog = mountAssignDialog()
    setAssignDialogBusy(dialog, true)
    syncAssignSubmit(dialog)
    expect(control(dialog, '[data-action="submit-assign"]').disabled).toBe(true)
  })

  it('closeAssignChrome ignores backdrop and Cancel while busy', () => {
    const dialog = mountAssignDialog()
    const closed = []
    dialog.close = () => { closed.push(true) }
    setAssignDialogBusy(dialog, true)
    expect(closeAssignChrome({ target: dialog })).toBe(true)
    expect(closeAssignChrome({ target: control(dialog, '[data-action="close-assign"]') })).toBe(true)
    expect(closed).toEqual([])
    setAssignDialogBusy(dialog, false)
    expect(closeAssignChrome({ target: dialog })).toBe(true)
    expect(closed).toEqual([true])
    expect(closeAssignChrome({ target: control(dialog, '[data-action="close-assign"]') })).toBe(true)
    expect(closed).toEqual([true, true])
  })

  it('listens for dialog cancel in the capture phase so Escape can be blocked', () => {
    const app = readFileSync(
      resolve(dirname(fileURLToPath(import.meta.url)), '../../../static/app.js'),
      'utf8',
    )
    expect(app).toMatch(/addEventListener\(\s*['"]cancel['"]\s*,\s*guardAssignCancel\s*,\s*true\s*\)/)
  })

  it('guardAssignCancel prevents default only while the dialog is busy', () => {
    const dialog = mountAssignDialog()
    const prevented = []
    const event = { target: dialog, preventDefault: () => prevented.push(true) }
    expect(guardAssignCancel(event)).toBe(false)
    expect(prevented).toEqual([])
    setAssignDialogBusy(dialog, true)
    expect(guardAssignCancel(event)).toBe(true)
    expect(prevented).toEqual([true])
  })

  it('runAssignWhileBusy clears Commenting when the request throws', async () => {
    const dialog = mountAssignDialog()
    await expect(runAssignWhileBusy(dialog, async () => {
      expect(control(dialog, '[data-action="submit-assign"]').textContent).toBe('Commenting')
      throw new Error('net')
    })).rejects.toThrow('net')
    expect(dialog.dataset.busy).not.toBe('true')
    expect(control(dialog, '[data-field="assign-note"]').disabled).toBe(false)
    expect(control(dialog, '[data-action="submit-assign"]').textContent).toBe('Assign & comment')
  })
})

const UUID_V4 = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/

const getRandomValuesOnly = {
  getRandomValues: (buf) => globalThis.crypto.getRandomValues(buf),
}

describe('createCommandId', () => {
  it('uses randomUUID when present', () => {
    expect(createCommandId({ randomUUID: () => '11111111-1111-4111-8111-111111111111' }))
      .toBe('11111111-1111-4111-8111-111111111111')
  })

  it('mints a v4 UUID from getRandomValues when randomUUID is missing', () => {
    const first = createCommandId(getRandomValuesOnly)
    const second = createCommandId(getRandomValuesOnly)
    expect(first).toMatch(UUID_V4)
    expect(second).toMatch(UUID_V4)
    expect(first).not.toBe(second)
  })
})

describe('assignPayload', () => {
  it('mints commandId via createId', () => {
    const dialog = mountAssignDialog()
    const body = assignPayload({
      dialog,
      row: { sourceRevision: 'rev-1', proposalDecisionFingerprint: 'fp-1', assignmentCommand: null },
      directory: { version: 'dir-1', operators: [{ accountId: 'op-1', displayName: 'Pat' }] },
      createId: () => 'cmd-fixed',
    })
    expect(body).toMatchObject({
      commandId: 'cmd-fixed',
      selectedAccountId: 'qe-a',
      assignmentReason: 'capacity',
      assignmentNote: 'handoff',
      recordedOperatorAccountId: 'op-1',
      actionKind: 'assign',
    })
  })

  it('still builds a body when randomUUID is absent', () => {
    const dialog = mountAssignDialog()
    const body = assignPayload({
      dialog,
      row: { sourceRevision: 'rev-1', proposalDecisionFingerprint: 'fp-1', assignmentCommand: null },
      directory: { version: 'dir-1', operators: [{ accountId: 'op-1', displayName: 'Pat' }] },
      createId: () => createCommandId(getRandomValuesOnly),
    })
    expect(body).not.toBeNull()
    expect(body.commandId).toMatch(UUID_V4)
  })
})
