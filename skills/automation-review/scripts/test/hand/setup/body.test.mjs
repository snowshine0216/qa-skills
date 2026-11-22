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

  // Clarified 2026-11-22: any body builder (get…Body…) a constants/customApp/ module exports.
  it('takes another body builder of a constants/customApp module (info.js getRemoveObjectsCustomAppBody)', () => {
    const body = { call: 'getRemoveObjectsCustomAppBody', module: 'tests/wdio/constants/customApp/info.js', args: { name: 'a', dropZoneRemoveFromReportByDefault: true } }
    expect(bodyRequest(body, 'tests/wdio')).toEqual({ module: body.module, input: { call: body.call, args: body.args } })
  })

  it.each([
    ['another function', { call: 'deleteEverything', module: MODULE, args: {} }],
    ['a body builder outside constants/customApp', { call: 'getCustomAppBody', module: 'tests/wdio/constants/other/customAppBody.js', args: {} }],
    ['arguments that are not one object', { call: 'getCustomAppBody', module: MODULE, args: [] }],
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

// Coordinator decision 2: the body's recorded literal assignments are applied after the evaluation.
describe('evaluateBody with assignments', () => {
  const withRun = (fn) => {
    const run = mkdtempSync(join(tmpdir(), 'body-'))
    try {
      const setup = { specFiles: 'evidence/_spec/bfcf6335', testRepo: { path: join(run, 'repo'), specRoot: 'tests/wdio' } }
      mkdirSync(join(run, setup.specFiles, 'tests/wdio/constants/customApp'), { recursive: true })
      writeFileSync(join(run, setup.specFiles, MODULE), 'export const getCustomAppBody = () => ({})\n')
      mkdirSync(join(run, 'repo', 'node_modules', 'lodash'), { recursive: true })
      writeFileSync(join(run, 'repo', 'node_modules', 'lodash', 'package.json'), '{}\n')
      return fn(run, setup)
    } finally {
      rmSync(run, { recursive: true, force: true })
    }
  }
  const spawn = () => ({ status: 0, stdout: '\nHAND_SETUP_BODY {"name":"n","homeScreen":{"homeLibrary":{}}}\n' })

  it('applies them to the evaluated body', () => withRun((run, setup) => {
    const body = { call: 'getCustomAppBody', module: MODULE, args: {}, assignments: [{ path: ['homeScreen', 'homeLibrary', 'showAllContents'], value: true, source: 'spec:a.spec.js@bfcf6335:L22' }] }
    expect(evaluateBody({ runDir: run, setup, body, spawn })).toEqual({ ok: true, value: { name: 'n', homeScreen: { homeLibrary: { showAllContents: true } } } })
  }))

  it('an assignment that cannot be applied is a setup failure with its reason', () => withRun((run, setup) => {
    const body = { call: 'getCustomAppBody', module: MODULE, args: {}, assignments: [{ path: ['nope', 'x'], value: 1 }] }
    expect(evaluateBody({ runDir: run, setup, body, spawn })).toEqual({ ok: false, status: 'body assignment path missing: nope' })
  }))
})
