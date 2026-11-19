import { describe, expect, it } from 'vitest'
import { auditActions } from '../../lib/hand/audit.mjs'

const AUDIT = Object.freeze({
  allowedActions: ['loginPage.login(***)', "libraryPage.openDossier('Sales')"],
  needsPermission: [{ step: 3, action: "toolbar.clickButton('Save')" }],
  approvedSteps: [],
})
const act = (action, step = null) => ({ step, action, target: 'x' })

describe('auditActions', () => {
  it('passes when every logged action is an allowed action (surrounding blanks ignored)', () => {
    expect(auditActions([act("libraryPage.openDossier('Sales')", 2), act(' loginPage.login(***) ')], AUDIT)).toEqual({ ok: true, violations: [] })
    expect(auditActions([], AUDIT)).toEqual({ ok: true, violations: [] })
  })

  it('accepts a scripted data-changing action without any approval (owner decision C)', () => {
    expect(auditActions([act("toolbar.clickButton('Save')", 3)], AUDIT)).toEqual({ ok: true, violations: [] })
    expect(auditActions([act("toolbar.clickButton('Save')", 3)], { ...AUDIT, approvedSteps: [3] }).ok).toBe(true)
  })

  it('still voids an off-list action next to a scripted save', () => {
    const share = act("toolbar.clickButton('Share')", 3)
    expect(auditActions([act("toolbar.clickButton('Save')", 3), share], AUDIT)).toEqual({ ok: false, violations: [share] })
  })

  it('flags anything not on the list, whatever step number it claims', () => {
    const other = act('clicked Delete on the dossier', 2)
    expect(auditActions([act('loginPage.login(***)', 1), other], AUDIT)).toEqual({ ok: false, violations: [other] })
  })

  it('treats a missing or malformed log as no actions (validation reports it)', () => {
    expect(auditActions(undefined, AUDIT)).toEqual({ ok: true, violations: [] })
  })
})
