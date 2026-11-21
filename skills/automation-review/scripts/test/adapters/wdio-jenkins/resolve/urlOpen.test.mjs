// Coordinator decisions (a) and (c), 2026-11-21: a script that goes to its object by a URL it builds
// from the base URL and constants (`browser.url(browser.options.baseUrl + 'app/' + X.project.id + '/'
// + X.id)`, TC84217; `switchToNewWindowWithUrl(await generateViewDossierLink(dossier3))`, TC84218)
// opens that URL; the project and object come from the one constant object whose ids it carries.
import { describe, it, expect } from 'vitest'
import { resolved, unresolved, validateCase } from '../../../../../../../lib/qa-review/index.mjs'
import { programOf, resolveSpecFields } from '../../../../lib/adapters/wdio-jenkins/resolve/index.mjs'
import { LIBRARY_DIR, SPEC_ROOT, fixtureFiles, fixtureSpecSources } from './fixtureSources.mjs'

const BASE = 'https://lib.example/MicroStrategyLibrary/'
const ENV = Object.freeze({
  baseUrl: resolved(BASE, 'console:L349'),
  ciUser: resolved('ci_user', 'console:L349'),
  password: unresolved('none', { secret: true }),
})
const PUBLISH = 'tests/wdio/specs/regression/library/MainPage_publish.spec.js'
const RESET = 'tests/wdio/specs/regression/dossier/Reset.spec.js'
const PROJECT = '9D8A49D54E04E0BE62C877ACC18A5A0A'
const sources = fixtureSpecSources(fixtureFiles(LIBRARY_DIR))
const program = programOf(sources, SPEC_ROOT)
const at = (path, line) => `spec:${path}@${sources.sha8}:L${line}`
const fieldsOf = (specPath, tcId, env = ENV) => resolveSpecFields({ program, specSources: sources, specPath: resolved(specPath, 'console:L1'), tcId, frames: [], env })

describe('resolveSpecFields: a URL built from the base URL and constants (decisions a, c)', () => {
  it('TC84217_01: browser.url(baseUrl + app/ + X.project.id + / + X.id) opens that URL; project and object from X', () => {
    const out = fieldsOf(PUBLISH, 'TC84217_01')
    expect(out.openUrl).toEqual(resolved(`${BASE}app/${PROJECT}/751C330C44471F34BF0081AFEE3B1120`, at(PUBLISH, 27)))
    expect(out.project).toEqual({ guid: resolved(PROJECT, at(PUBLISH, 11)), name: resolved('MicroStrategy Tutorial', at(PUBLISH, 12)) })
    expect(out.object).toEqual({ guid: resolved('751C330C44471F34BF0081AFEE3B1120', at(PUBLISH, 8)), name: resolved('Dossier sanity_MDX RA', at(PUBLISH, 9)) })
  })

  it('TC84217_02: the /edit suffix is kept', () => {
    expect(fieldsOf(PUBLISH, 'TC84217_02').openUrl.value).toBe(`${BASE}app/${PROJECT}/751C330C44471F34BF0081AFEE3B1120/edit`)
  })

  it('TC84218: the link generateViewDossierLink builds (urlParser of the base URL + the ids of dossier3)', () => {
    const out = fieldsOf(RESET, 'TC84218')
    expect(out.openUrl.value).toBe(`${BASE}app/${PROJECT}/957A9C7B462A52FA24A07B8BA02F788F`)
    expect(out.object.guid.value).toBe('957A9C7B462A52FA24A07B8BA02F788F')
    expect(out.project.guid.value).toBe(PROJECT)
  })

  it('a base URL urlParser would change (a query) leaves TC84218 unresolved, naming why', () => {
    const out = fieldsOf(RESET, 'TC84218', { ...ENV, baseUrl: resolved(`${BASE}?x=1`, 'console:L349') })
    expect(out.openUrl.unresolved).toMatch(/urlParser/)
  })

  it('a URL that names no constant object stays unresolved', () => {
    expect(fieldsOf(PUBLISH, 'TC84217_99').openUrl.unresolved).toBeTruthy()
  })

  it('the resolved fields pass the Case contract (spec-sourced open URL with project and object)', () => {
    const out = fieldsOf(PUBLISH, 'TC84217_01')
    const kase = {
      apiVersion: 'qa-review/v1', kind: 'Case', caseId: 'afternoon:2026-11-20:wdio-jenkins:J:TC84217_01', caseKey: 'wdio-jenkins:J:TC84217_01', tcId: 'TC84217_01', job: 'J', source: 'V',
      build: { number: 1, url: 'https://j/1/', consoleUrl: 'https://j/1/console', consoleTextUrl: 'https://j/1/consoleText', timestamp: '2026-11-20T00:00:00Z' },
      title: resolved('t', 'console:L1'), spec: resolved(PUBLISH, 'console:L1'), account: { user: out.user, password: resolved('x', 'console:L1', { secret: true }), ciUser: ENV.ciUser, webServerUser: ENV.ciUser },
      baseUrl: ENV.baseUrl, project: out.project, object: out.object, openUrl: out.openUrl,
      server: { libraryVersion: resolved('1', 'console:L1'), iServerVersion: resolved('1', 'console:L1') }, testRepo: { repo: resolved('r', 'console:L1'), commit: resolved('c', 'console:L1') },
      actions: out.actions, expected: resolved('e', 'console:L1'), actual: resolved('a', 'console:L1'), excerpt: '', attempts: [], signals: [], signature: 'aaaa1111', cluster: 'J#1:aaaa1111', evidence: [], decision: null, prose: null, hand: null,
    }
    expect(validateCase(kase).errors).toEqual([])
  })
})
