// What hand-setup prints (clarified 2026-11-22: several steps), pure.
import { describe, expect, it } from 'vitest'
import { cleanupPrinted, setupPrinted } from '../../../lib/hand/setup/printed.mjs'

const BASE = 'https://lib.test/L/'
const P = 'B7CA92F04B9FAE8D941C3E9B7E0CD754'
const APP = 'A'.repeat(32)
const COPY = 'C'.repeat(32)

describe('setupPrinted', () => {
  it('one custom app without names stays exactly { id, openUrl }', () => {
    expect(setupPrinted(BASE, [{ recipe: 'custom-app.create', args: { body: {} } }], [{ id: APP, openUrl: `${BASE}app/config/${APP}` }]))
      .toEqual({ id: APP, openUrl: `${BASE}app/config/${APP}` })
  })

  it('named steps add objects under the script names; id is the opened object; unsafe names are left out', () => {
    const steps = [
      { recipe: 'custom-app.create', args: { as: 'appId', body: {} } },
      { recipe: 'object.copy', args: { as: 'copy', open: { app: 'appId', projectId: P, suffix: '' } } },
      { recipe: 'object.copy', args: { as: '__proto__' } },
    ]
    const results = [{ id: APP, openUrl: 'x' }, { id: COPY, name: 'RPT_1' }, { id: 'D'.repeat(32), name: 'RPT_2' }]
    expect(setupPrinted(BASE, steps, results)).toEqual({
      id: COPY,
      openUrl: `${BASE}app/config/${APP}/${P}/${COPY}`,
      objects: { appId: { id: APP }, copy: { id: COPY, name: 'RPT_1' } },
    })
  })

  it('is null when the open URL cannot be composed', () => {
    expect(setupPrinted(BASE, [{ recipe: 'object.copy', args: { as: 'c', open: { app: 'nope', projectId: P, suffix: '' } } }], [{ id: COPY }])).toBeNull()
  })
})

describe('cleanupPrinted', () => {
  it('sums the deleted counts of the cleanup steps', () => {
    expect(cleanupPrinted([{ deleted: 2 }, { deleted: 1 }, { ok: true }])).toEqual({ deleted: 3 })
  })
})
