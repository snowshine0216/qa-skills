import { describe, it, expect } from 'vitest'
import { evaluateMojo, servedUrl } from '../lib/mojo.mjs'

const PREFIX = 'production/code/mojo/js/source/'
const PATCH = "@@\n-  a(oldThing);\n+  a(oldThing, 'isVizCopyContentEnabled');"

function deps({ served = {}, blobs = {}, files }) {
  return {
    github: {
      prFiles: () => files,
      fileAtRef: (repo, path, ref) => blobs[`${path}@${ref}`],
    },
    served: (url) => served[url] ?? { status: 404, body: '' },
  }
}

const TARGET = { label: 'env TEC', libraryUrl: 'https://h/MicroStrategyLibrary', proxy: 'http://p:1', tagFor: async () => 'wd678' }
const input = (d, target = TARGET) => ({
  pr: { repoFull: 'mstr-kiai/mojojs', number: 10752 },
  merge: { mergeSha: 'm1' },
  target,
  deps: d,
})

describe('servedUrl', () => {
  it('maps a source path to the served javascript path', () => {
    expect(servedUrl('https://h/Lib', `${PREFIX}vi/ui/rw/VizBox.js`)).toBe('https://h/Lib/javascript/mojo/js/source/vi/ui/rw/VizBox.js')
  })
  it('percent-encodes each path segment', () => {
    expect(servedUrl('https://h/Lib', `${PREFIX}a b/[x]#?.js`)).toBe('https://h/Lib/javascript/mojo/js/source/a%20b/%5Bx%5D%23%3F.js')
  })
})

describe('evaluateMojo', () => {
  const url = 'https://h/MicroStrategyLibrary/javascript/mojo/js/source/vi/VizBox.js'
  const files = [
    { filename: `${PREFIX}vi/VizBox.js`, status: 'modified', patch: PATCH },
    { filename: 'production/code/mojo/css/a.scss', status: 'modified', patch: '+x' },
    { filename: `${PREFIX}old/Gone.js`, status: 'removed', patch: '-x' },
  ]

  it('included when the served file carries every added token', async () => {
    const d = deps({
      files,
      served: { [url]: { status: 200, body: "a(b,'isVizCopyContentEnabled')" } },
      blobs: { [`${PREFIX}vi/VizBox.js@m1`]: "a(oldThing, 'isVizCopyContentEnabled')" },
    })
    const result = await evaluateMojo(input(d))
    expect(result).toEqual({
      method: 'fingerprint',
      verdict: 'included',
      evidence: {
        libraryUrl: 'https://h/MicroStrategyLibrary',
        webDossierTag: 'wd678',
        files: [{
          path: 'vi/VizBox.js', url, verdict: 'included',
          counts: [{ token: 'isVizCopyContentEnabled', served: 1, merge: 1 }],
        }],
      },
    })
  })
  it('not-included when the served file lacks a token', async () => {
    const d = deps({
      files,
      served: { [url]: { status: 200, body: 'a(b)' } },
      blobs: { [`${PREFIX}vi/VizBox.js@m1`]: "a(oldThing, 'isVizCopyContentEnabled')" },
    })
    expect((await evaluateMojo(input(d))).verdict).toBe('not-included')
  })
  it('not-included when a file the PR added is not served', async () => {
    const d = deps({ files: [{ filename: `${PREFIX}vi/New.js`, status: 'added', patch: '+ newFeatureThing()' }], blobs: { [`${PREFIX}vi/New.js@m1`]: 'newFeatureThing()' } })
    const result = await evaluateMojo(input(d))
    expect(result.verdict).toBe('not-included')
    expect(result.evidence.files[0]).toMatchObject({ verdict: 'not-included', servedStatus: 404 })
  })
  it('throws when a modified file is not served', async () => {
    const d = deps({ files, blobs: { [`${PREFIX}vi/VizBox.js@m1`]: 'x' } })
    await expect(evaluateMojo(input(d))).rejects.toThrow(/served .*VizBox.js returned HTTP 404/)
  })
  it('unknown, naming the file, when one served file has no fingerprint', async () => {
    const url2 = 'https://h/MicroStrategyLibrary/javascript/mojo/js/source/vi/Big.js'
    const d = deps({
      files: [files[0], { filename: `${PREFIX}vi/Big.js`, status: 'modified' }],
      served: { [url]: { status: 200, body: "a(b,'isVizCopyContentEnabled')" }, [url2]: { status: 200, body: 'x()' } },
      blobs: { [`${PREFIX}vi/VizBox.js@m1`]: "a(oldThing, 'isVizCopyContentEnabled')", [`${PREFIX}vi/Big.js@m1`]: 'x()' },
    })
    const result = await evaluateMojo(input(d))
    expect(result).toMatchObject({ verdict: 'unknown', reason: 'no fingerprint for vi/Big.js (no patch, or no distinctive code token in the merge file)' })
  })
  it('unknown without a Library URL or without mojo source files', async () => {
    const noUrl = await evaluateMojo(input(deps({ files }), { ...TARGET, libraryUrl: null }))
    expect(noUrl).toMatchObject({ verdict: 'unknown', reason: 'mojojs fingerprint needs --env with QA_ENV_<SLOT>_LIBRARY_URL' })
    const noFiles = await evaluateMojo(input(deps({ files: [files[1]] })))
    expect(noFiles).toMatchObject({ verdict: 'unknown', reason: `PR changes no served file under ${PREFIX}` })
  })
})
