import { describe, expect, it } from 'vitest'
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { bodyRequest, evaluateBody, parseBodyOutput } from '../../../lib/hand/setup/body.mjs'

const MODULE = 'tests/wdio/constants/customApp/customAppBody.js'

describe('bodyRequest', () => {
  it('takes getCustomAppBody of customAppBody.js, or an export of a constants module', () => {
    expect(bodyRequest({ call: 'getCustomAppBody', module: MODULE, args: { v: 1 } }, 'tests/wdio')).toEqual({ module: MODULE, input: { call: 'getCustomAppBody', args: { v: 1 } } })
    expect(bodyRequest({ export: 'disableNewDossier', module: 'tests/wdio/constants/customApp/info.js' }, 'tests/wdio')).toEqual({ module: 'tests/wdio/constants/customApp/info.js', input: { export: 'disableNewDossier' } })
  })

  it.each([
    ['another function', { call: 'deleteEverything', module: MODULE, args: {} }],
    ['a module outside constants', { call: 'getCustomAppBody', module: 'tests/wdio/api/customApp/customAppBody.js', args: {} }],
    ['a traversal', { export: 'x', module: 'tests/wdio/constants/../api/x.js' }],
    ['an export name that is code', { export: 'x; process.exit()', module: 'tests/wdio/constants/customApp/info.js' }],
  ])('refuses %s', (_, body) => {
    expect(bodyRequest(body, 'tests/wdio').error).toBeTruthy()
  })
})

describe('parseBodyOutput', () => {
  it('reads the last marker line and ignores what the module printed', () => {
    expect(parseBodyOutput('Error: correct version is required\n\nHAND_SETUP_BODY {"name":"a"}\n')).toEqual({ name: 'a' })
    expect(parseBodyOutput('nothing')).toBeNull()
  })
})

describe('evaluateBody refusals before any child runs', () => {
  it('a module not saved with the spec sources, or no lodash in the test repo', () => {
    const run = mkdtempSync(join(tmpdir(), 'body-'))
    try {
      const setup = { specFiles: 'evidence/_spec/7c8d9e0f', testRepo: { path: join(run, 'repo'), specRoot: 'tests/wdio' } }
      const body = { call: 'getCustomAppBody', module: MODULE, args: {} }
      const spawn = () => { throw new Error('no child expected') }
      expect(evaluateBody({ runDir: run, setup, body, spawn })).toEqual({ ok: false, status: 'body module not saved with the spec sources' })
      mkdirSync(join(run, setup.specFiles, 'tests/wdio/constants/customApp'), { recursive: true })
      writeFileSync(join(run, setup.specFiles, MODULE), 'export const getCustomAppBody = () => ({})\n')
      expect(evaluateBody({ runDir: run, setup, body, spawn })).toEqual({ ok: false, status: 'lodash not found in the test repo checkout' })
    } finally {
      rmSync(run, { recursive: true, force: true })
    }
  })
})
