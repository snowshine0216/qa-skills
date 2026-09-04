import { describe, expect, it } from 'vitest'
import { createJfrogManifests } from '../../lib/artifacts/jfrogManifests.mjs'

describe('createJfrogManifests', () => {
  it('uses injected native fetch and the manifest path without exposing its token in errors', async () => {
    const calls = []
    const fetchFn = async (url, options) => {
      calls.push({ url, options })
      return { ok: true, json: async () => ({ BIWeb: { version: 'bi-1' } }) }
    }
    const manifests = createJfrogManifests({ fetchFn, config: { JFROG_TOKEN: 'secret-value' }, baseUrl: 'https://jfrog.example' })
    await expect(manifests.webDossier('war-1')).resolves.toEqual({ BIWeb: { version: 'bi-1' } })
    expect(calls[0].url).toContain('/m2021/web-dossier/war-1/web-dossier-war-1.json')
    expect(calls[0].options.headers.Authorization).toBe('Bearer secret-value')
  })

  it('reports an artifact/status failure without including the authentication token', async () => {
    const manifests = createJfrogManifests({ fetchFn: async () => ({ ok: false, status: 401 }), config: { JFROG_TOKEN: 'secret-value' } })
    await expect(manifests.webDossier('war-1')).rejects.toThrow('web-dossier war-1 (401)')
    await expect(manifests.webDossier('war-1')).rejects.not.toThrow('secret-value')
  })

  it('treats a missing retained manifest as a non-match while preserving authentication failures', async () => {
    const missing = createJfrogManifests({ fetchFn: async () => ({ ok: false, status: 404 }), config: { JFROG_TOKEN: 'secret-value' } })
    await expect(missing.webDossier('discarded-war')).resolves.toBeNull()
  })

  it('uses the artifact names supplied by the route', async () => {
    const calls = []
    const manifests = createJfrogManifests({
      fetchFn: async (url) => { calls.push(url); return { ok: true, json: async () => ({}), text: async () => 'abc' } },
      config: { JFROG_TOKEN: 'secret-value' }, baseUrl: 'https://jfrog.example',
      artifacts: { web_dossier_artifact: 'custom-war', biweb_artifact: 'custom-biweb', mojojs_artifact: 'custom-mojo' },
    })
    await manifests.webDossier('war-1')
    await manifests.biweb('bi-1')
    await manifests.mojoCommit('mojo-1')
    expect(calls).toEqual(expect.arrayContaining([
      expect.stringContaining('/custom-war/war-1/custom-war-war-1.json'),
      expect.stringContaining('/custom-biweb/bi-1/custom-biweb-bi-1.json'),
      expect.stringContaining('/custom-mojo/mojo-1/custom-mojo-mojo-1.zip.commithash'),
    ]))
  })
})
