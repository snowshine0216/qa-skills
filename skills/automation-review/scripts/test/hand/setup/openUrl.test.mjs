// The open URL hand-setup prints once, after all setup steps (Clarified 2026-11-22: runtime REST copies).
import { describe, expect, it } from 'vitest'
import { finalOpenUrl, objectUrl } from '../../../lib/hand/setup/openUrl.mjs'

const BASE = 'https://lib.test/MicroStrategyLibrary/'
const P = 'B7CA92F04B9FAE8D941C3E9B7E0CD754'
const APP = 'A'.repeat(32)
const COPY = 'C'.repeat(32)
const app = { recipe: 'custom-app.create', args: { as: 'reportModeAppId', body: {} } }
const copy = (open) => ({ recipe: 'object.copy', args: { as: 'noDeps', open } })

describe('objectUrl (LibraryPage.openDossierById / editDossierByUrl / editReportByUrl)', () => {
  it('is app/config/<app>/<project>/<id><suffix> with an app, else app/<project>/<id><suffix>', () => {
    expect(objectUrl(BASE, { appId: APP, projectId: P, id: COPY, suffix: '' })).toBe(`${BASE}app/config/${APP}/${P}/${COPY}`)
    expect(objectUrl('https://lib.test/MicroStrategyLibrary', { appId: null, projectId: P, id: COPY, suffix: '/edit' })).toBe(`${BASE}app/${P}/${COPY}/edit`)
  })
})

describe('finalOpenUrl', () => {
  it('composes the opened step from its own id and the id of the app step it names', () => {
    const steps = [app, copy({ app: 'reportModeAppId', projectId: P, suffix: '' })]
    expect(finalOpenUrl(BASE, steps, [{ id: APP, openUrl: `${BASE}app/config/${APP}` }, { id: COPY }])).toBe(`${BASE}app/config/${APP}/${P}/${COPY}`)
  })

  it('without a step that opens, it is the first step\'s own open URL (a custom app alone)', () => {
    expect(finalOpenUrl(BASE, [app], [{ id: APP, openUrl: `${BASE}app/config/${APP}` }])).toBe(`${BASE}app/config/${APP}`)
  })

  it.each([
    ['an app no step creates', [copy({ app: 'other', projectId: P, suffix: '' })], [{ id: COPY }]],
    ['a suffix LibraryPage does not build', [copy({ app: null, projectId: P, suffix: '/../x' })], [{ id: COPY }]],
    ['a project that is not a GUID', [copy({ app: null, projectId: '../users', suffix: '' })], [{ id: COPY }]],
    ['an id that is not a GUID', [copy({ app: null, projectId: P, suffix: '' })], [{ id: 'x/y' }]],
  ])('is null for %s', (_, steps, results) => {
    expect(finalOpenUrl(BASE, steps, results)).toBeNull()
  })
})
