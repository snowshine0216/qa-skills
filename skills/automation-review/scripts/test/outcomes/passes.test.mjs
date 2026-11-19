import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import { join, dirname } from 'node:path'
import { fileURLToPath } from 'node:url'
import { observationOf, passesFor, seesPass } from '../../lib/outcomes/passes.mjs'

const fixture = (name) =>
  readFileSync(join(dirname(fileURLToPath(import.meta.url)), '../adapters/wdio-jenkins/parse/fixtures', name), 'utf8')

const ROOT = 'tests/wdio'
const MENUBAR = `${ROOT}/specs/regression/reportEditor/ReportEditor_menubar.spec.js`
const DE = `${ROOT}/specs/regression/reportEditor/reportDerivedElements`
const raw = (job, number, file, result = 'SUCCESS') => ({ job, build: { number, result }, consoleText: fixture(file) })

const green = observationOf(raw('Menubar', 1040, 'menubar-1040.console.txt'), ROOT)
const failed = observationOf(raw('Menubar', 1031, 'menubar-1031.console.txt', 'FAILURE'), ROOT)
const de = observationOf(raw('LibraryWeb_Report_DerivedElements', 23, 'derivedElements-23.console.txt', 'FAILURE'), ROOT)

const call = (over = {}) => ({ origin: 'areview', id: 'reporteditor:2026-11-18:wdio-jenkins:Menubar:TC85654', job: 'Menubar', tcId: 'TC85654', build: 1031, spec: MENUBAR, ...over })

describe('observationOf: what one completed build says (pure)', () => {
  it('reads the green Menubar build: spec passed, nothing failed, commit and Library version', () => {
    expect(green).toEqual({
      job: 'Menubar', build: 1040, result: 'SUCCESS', completed: true, uncertain: false,
      specs: [{ path: MENUBAR, status: 'PASSED' }], failedTcIds: [], failedSpecs: [],
      commit: '1c0ffee5d18d45f38a38ee5ff9916a2ee7c43b8e', libraryVersion: '11.6.1100.01311',
    })
  })

  it('reads a failed build: the failed list and the specs that listed failures', () => {
    expect(de.failedTcIds).toContain('BCIN-152_04')
    expect(de.failedSpecs).toEqual([`${DE}/ReportEditor_derivedElements.spec.js`, `${DE}/ReportEditor_derivedElementsEligibility.spec.js`])
    expect(de.completed).toBe(true)
  })

  it('an aborted build or one without the suite summary is not completed; no console → null', () => {
    expect(observationOf(raw('Menubar', 1040, 'menubar-1040.console.txt', 'ABORTED'), ROOT).completed).toBe(false)
    const cut = { job: 'Menubar', build: { number: 1040, result: 'SUCCESS' }, consoleText: fixture('menubar-1040.console.txt').split('*****')[0] }
    expect(observationOf(cut, ROOT).completed).toBe(false)
    expect(observationOf({ job: 'X', build: { number: 1, result: 'SUCCESS' }, consoleText: null }, ROOT)).toBeNull()
  })

  it('an unexpandable failed-list token makes the build uncertain', () => {
    const text = `${fixture('menubar-1040.console.txt')}\nFailed test cases:\nTC1_*\n`
    expect(observationOf({ job: 'Menubar', build: { number: 1040, result: 'SUCCESS' }, consoleText: text }, ROOT).uncertain).toBe(true)
  })
})

describe('seesPass: a TC passes only when its spec ran in a completed build and it is not failed (pure)', () => {
  it.each([
    ['the green later build of the same job', call(), green, true],
    ['a Grok call naming the spec by file name', call({ origin: 'grok', spec: 'ReportEditor_menubar.spec.js' }), green, true],
    ['a call with an unknown build (any completed build of this run counts)', call({ build: null }), green, true],
    ['the same build that failed (not a later build)', call({ build: 1040 }), green, false],
    ['another job', call({ job: 'Other' }), green, false],
    ['the spec did not run in that build (no evidence)', call({ spec: `${ROOT}/specs/regression/reportEditor/Other.spec.js` }), green, false],
    ['an unknown spec (no evidence)', call({ spec: null }), green, false],
    ['the TC is in the failed list', call({ build: 1000 }), failed, false],
    ['the build is not completed', call(), { ...green, completed: false }, false],
    ['the failed list is uncertain', call(), { ...green, uncertain: true }, false],
    ['the spec crashed (FAILED with no TC listed for it)', call(), { ...green, specs: [{ path: MENUBAR, status: 'FAILED' }] }, false],
    ['the spec never finished (last status RUNNING)', call(), { ...green, specs: [{ path: MENUBAR, status: 'RUNNING' }] }, false],
  ])('%s → %s', (_, c, obs, expected) => {
    expect(seesPass(c, obs)).toBe(expected)
  })

  it('a TC not failed in a spec that failed for other TCs passes', () => {
    const c = call({ job: 'LibraryWeb_Report_DerivedElements', tcId: 'BCIN-152_99', build: 20, spec: `${DE}/ReportEditor_derivedElements.spec.js` })
    expect(seesPass(c, de)).toBe(true)
    expect(seesPass({ ...c, tcId: 'BCIN-152_04' }, de)).toBe(false)
  })
})

describe('passesFor', () => {
  it('pairs each call with the first observation that shows its pass, and drops the rest', () => {
    const calls = [call(), call({ id: 'x', tcId: 'TC1', job: 'Other' })]
    expect(passesFor(calls, [failed, green])).toEqual([{ call: calls[0], pass: green }])
  })
})
