import { describe, expect, it } from 'vitest'
import { apiBase, customAppUrl, libraryRest } from '../../../lib/hand/setup/rest.mjs'

const ID = '0A1B2C3D4E5F60718293A4B5C6D7E8F9'
const answer = (status, headers = {}) => new Response(null, { status, headers })

describe('URLs (web-dossier urlParser / openCustomAppById)', () => {
  it('apiBase drops the query, fragment and app/config part and ends with a slash', () => {
    expect(apiBase('https://h/L?x=1#y')).toBe('https://h/L/')
    expect(apiBase(`https://h/L/app/config/${ID}/`)).toBe('https://h/L/')
  })

  it('customAppUrl is app/config/<id> under the base URL', () => {
    expect(customAppUrl('https://h/L', ID)).toBe(`https://h/L/app/config/${ID}`)
  })
})

describe('libraryRest', () => {
  it('a create answered without an app id in Location is create no id', async () => {
    const rest = libraryRest({ baseUrl: 'https://h/L/', fetch: async () => answer(204, { location: '/L/api/v2/applications/' }) })
    expect(await rest.createApp({ token: 't', cookie: '' }, {})).toEqual({ ok: false, status: 'create no id' })
  })

  it('delete refuses anything but an app id, without a request', async () => {
    let called = false
    const rest = libraryRest({ baseUrl: 'https://h/L/', fetch: async () => { called = true; return answer(204) } })
    expect(await rest.deleteApp({ token: 't', cookie: '' }, '../users/1')).toEqual({ ok: false, status: 'delete refused: not an app id' })
    expect(called).toBe(false)
  })

  // Clarified 2026-11-22: ownedObjectRest.js copyObject / deleteObject at the failing commit.
  const P = 'B7CA92F04B9FAE8D941C3E9B7E0CD754'
  const SRC = '0DAA9C668B4921FB3172AC883B4CC147'
  const FOLDER = '5D078F27E34F3FA2F407DBAD10C111E5'
  const session = { token: 't', cookie: 'c=1' }
  const recording = (res) => {
    const seen = []
    return { seen, fetch: async (url, init) => { seen.push({ url, init }); return res() } }
  }

  it('copyObject posts { name, folderId } to api/objects/<source>/copy?type=<n> under the project and answers the copy id', async () => {
    const lib = recording(() => new Response(JSON.stringify({ id: ID, name: 'n' }), { status: 201 }))
    const rest = libraryRest({ baseUrl: 'https://h/L/', fetch: lib.fetch })
    expect(await rest.copyObject(session, { sourceId: SRC, type: 3, projectId: P, name: 'RPT_x_TC10_1', folderId: FOLDER })).toEqual({ ok: true, id: ID })
    expect(lib.seen[0].url).toBe(`https://h/L/api/objects/${SRC}/copy?type=3`)
    expect(lib.seen[0].init.method).toBe('POST')
    expect(lib.seen[0].init.headers).toMatchObject({ 'X-MSTR-AuthToken': 't', Cookie: 'c=1', 'X-MSTR-ProjectID': P, 'Content-Type': 'application/json' })
    expect(JSON.parse(lib.seen[0].init.body)).toEqual({ name: 'RPT_x_TC10_1', folderId: FOLDER })
  })

  it('copyObject names a refused or id-less answer, and refuses ids that are not GUIDs without a request', async () => {
    expect(await libraryRest({ baseUrl: 'https://h/L/', fetch: async () => answer(403) }).copyObject(session, { sourceId: SRC, type: 3, projectId: P, name: 'n', folderId: FOLDER })).toEqual({ ok: false, status: 'copy 403' })
    expect(await libraryRest({ baseUrl: 'https://h/L/', fetch: async () => new Response('{}', { status: 200 }) }).copyObject(session, { sourceId: SRC, type: 3, projectId: P, name: 'n', folderId: FOLDER })).toEqual({ ok: false, status: 'copy no id' })
    const lib = recording(() => answer(201))
    const rest = libraryRest({ baseUrl: 'https://h/L/', fetch: lib.fetch })
    expect(await rest.copyObject(session, { sourceId: '../users', type: 3, projectId: P, name: 'n', folderId: FOLDER })).toEqual({ ok: false, status: 'copy refused: not an object id' })
    expect(await rest.copyObject(session, { sourceId: SRC, type: '3&x=1', projectId: P, name: 'n', folderId: FOLDER })).toEqual({ ok: false, status: 'copy refused: not an object id' })
    expect(lib.seen).toEqual([])
  })

  it('deleteObject deletes api/objects/<id>?type=<n> under the project; anything but a GUID is refused', async () => {
    const lib = recording(() => answer(204))
    const rest = libraryRest({ baseUrl: 'https://h/L/', fetch: lib.fetch })
    expect(await rest.deleteObject(session, { id: ID, type: 3, projectId: P })).toEqual({ ok: true })
    expect(lib.seen[0].url).toBe(`https://h/L/api/objects/${ID}?type=3`)
    expect(lib.seen[0].init).toMatchObject({ method: 'DELETE', headers: { 'X-MSTR-ProjectID': P } })
    expect(await rest.deleteObject(session, { id: 'x', type: 3, projectId: P })).toEqual({ ok: false, status: 'delete refused: not an object id' })
    expect(lib.seen).toHaveLength(1)
    expect(await libraryRest({ baseUrl: 'https://h/L/', fetch: async () => answer(404) }).deleteObject(session, { id: ID, type: 3, projectId: P })).toEqual({ ok: false, status: 'delete 404' })
  })

  it('a login answered other than 204 names the status', async () => {
    const rest = libraryRest({ baseUrl: 'https://h/L/', fetch: async () => answer(401) })
    expect(await rest.login({ user: 'u', password: 'p' })).toEqual({ ok: false, status: 'login 401' })
  })
})
