import { describe, expect, it } from 'vitest'
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { dirname, join } from 'node:path'

const fixturesRoot = join(dirname(fileURLToPath(import.meta.url)), 'fixtures')
const fixture = (route, name) => JSON.parse(readFileSync(join(fixturesRoot, route, name), 'utf8'))

const cases = [
  ['web-dossier#24627', 'web-dossier/m2021'],
  ['web-dossier#24628', 'web-dossier/m2609'],
  ['react-report-editor#1706', 'react-report-editor/m2021'],
  ['react-report-editor#1697', 'react-report-editor/m2609'],
  ['react-report-editor#1707', 'react-report-editor/m2609'],
  ['server#13851', 'server/m2021'],
  ['server#13852', 'server/m2609'],
  ['mojojs#10126', 'mojojs/m2021'],
]

describe('frozen evidence fixture contract', () => {
  it.each(cases)('%s preserves build and embedded-artifact correlation fields', (_caseName, route) => {
    const source = fixture(route, 'source-build.json')
    const image = fixture(route, 'container-build.json')

    expect(source).toMatchObject({ number: expect.any(Number), version: expect.any(String), checkout_sha: expect.any(String) })
    expect(image).toMatchObject({ number: expect.any(Number), tag: expect.any(String), checkout_sha: expect.any(String) })
    expect(image.embedded_artifact).toMatchObject({ id: expect.any(String) })
  })

  it('preserves the complete MojoJS to web-dossier manifest chain and sidecar fallback', () => {
    const manifest = fixture('mojojs/m2021', 'web-dossier-manifest.json')
    const biweb = fixture('mojojs/m2021', 'biweb-manifest.json')
    const sidecar = fixture('mojojs/m2021', 'mojojs-commithash.json')

    expect(manifest).toMatchObject({ 'web-dossier': { commit_hash: expect.any(String) }, BIWeb: { version: expect.any(String) } })
    expect(biweb).toMatchObject({ MojoJS: { version: expect.any(String), commit_hash: expect.any(String) } })
    expect(sidecar).toMatchObject({ commit_hash: expect.any(String) })
    expect(fixture('mojojs/m2021', 'source-build.json').containing_war).toMatchObject({
      number: expect.any(Number), version: expect.any(String), checkout_sha: expect.any(String),
    })
  })
})
