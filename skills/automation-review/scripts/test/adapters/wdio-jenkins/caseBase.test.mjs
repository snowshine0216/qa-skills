// assembleCase: the spec's optional parts reach the Case (SPEC-hand-check F1 shape (b), F1d setup account).
import { describe, expect, it } from 'vitest'
import { resolved, unresolved } from '../../../../../../lib/qa-review/index.mjs'
import { assembleCase, specFields } from '../../../lib/adapters/wdio-jenkins/caseBase.mjs'

const ENV = Object.freeze({ baseUrl: resolved('https://lib.test/MicroStrategyLibrary/', 'console:L1'), ciUser: resolved('ci', 'console:L1'), password: unresolved('none', { secret: true }) })
const SETUP = Object.freeze([{ recipe: 'custom-app.create', args: {}, source: 'spec:a.spec.js@7c8d9e0f:L48' }])
const SETUP_ACCOUNT = Object.freeze({ user: resolved('mstr1', 'constant:info.mstrUser.credentials.username'), password: resolved('pw-setup', 'constant:info.mstrUser.credentials.password', { secret: true }) })

const caseOf = (spec) => assembleCase({
  raw: { job: 'Job', source: 'jenkins' }, context: { runId: 'synth:2026-11-20' }, tcId: 'TC90192_04',
  build: { number: 1 }, env: ENV, spec: { ...specFields(), ...spec }, title: 't', specPath: resolved('a.spec.js', 'console:L1'),
  excerpt: null, attempts: [], actual: null, signature: 'sig',
})

describe('assembleCase: setup steps and the setup account', () => {
  it('carries setup, cleanup and setupAccount when the spec gives them', () => {
    const kase = caseOf({ setup: SETUP, cleanup: [], setupAccount: SETUP_ACCOUNT })
    expect(kase.setup).toEqual(SETUP)
    expect(kase.setupAccount).toEqual(SETUP_ACCOUNT)
  })

  it('has no setupAccount without one', () => {
    expect(Object.hasOwn(caseOf({}), 'setupAccount')).toBe(false)
  })
})
