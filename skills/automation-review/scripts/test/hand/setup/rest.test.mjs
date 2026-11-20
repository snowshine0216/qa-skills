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

  it('a login answered other than 204 names the status', async () => {
    const rest = libraryRest({ baseUrl: 'https://h/L/', fetch: async () => answer(401) })
    expect(await rest.login({ user: 'u', password: 'p' })).toEqual({ ok: false, status: 'login 401' })
  })
})
