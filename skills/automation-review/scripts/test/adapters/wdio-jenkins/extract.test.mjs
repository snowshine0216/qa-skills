import { describe, it, expect } from 'vitest'
import { readFileSync, readdirSync } from 'node:fs'
import { createHash } from 'node:crypto'
import { join, dirname } from 'node:path'
import { fileURLToPath } from 'node:url'
import { extract } from '../../../lib/adapters/wdio-jenkins/extract.mjs'
import { signatureOf } from '../../../lib/adapters/wdio-jenkins/signature.mjs'
import { validateCase, isResolved } from '../../../../../../lib/qa-review/index.mjs'

const FIXTURES = join(dirname(fileURLToPath(import.meta.url)), 'parse', 'fixtures')
const fixture = (name) => readFileSync(join(FIXTURES, name), 'utf8')
const sha256 = (text) => createHash('sha256').update(text).digest('hex')

const CONTEXT = Object.freeze({ runId: 'reporteditor:2026-11-18', profile: { id: 'reporteditor', testRepo: { specRoot: 'tests/wdio' } } })
const URL = 'http://jenkins.test:8080/job/LibraryWeb_Report_DerivedElements/23/'
const DE_SPEC = 'tests/wdio/specs/regression/reportEditor/reportDerivedElements/ReportEditor_derivedElements.spec.js'

const raw = (consoleText, extra = {}) => ({
  job: 'LibraryWeb_Report_DerivedElements',
  source: 'ReportEditor',
  parent: null,
  build: { number: 23, url: URL, timestamp: Date.parse('2026-11-17T22:50:00Z'), result: 'FAILURE' },
  consolePath: 'evidence/_consoles/LibraryWeb_Report_DerivedElements_23.txt',
  consoleText,
  consoleError: null,
  ...extra,
})

const invalid = (cases) => cases.map((c) => [c.caseId, validateCase(c).errors]).filter(([, e]) => e.length > 0)

describe('extract on DerivedElements #23', () => {
  const text = fixture('derivedElements-23.console.txt')
  const cases = extract(raw(text), CONTEXT)
  const tc01 = cases.find((c) => c.tcId === 'BCIN-152_01')

  it('yields one Case per failed TC, in console order', () => {
    expect(cases.map((c) => c.tcId)).toEqual(['01', '02', '03', '04', '05', '06', '10', '11'].map((s) => `BCIN-152_${s}`))
  })

  it('every Case validates', () => {
    expect(invalid(cases)).toEqual([])
  })

  it('gives each TC three failed attempts with the first message', () => {
    expect(cases.every((c) => c.attempts.length === 3 && c.attempts.every((a) => a.outcome === 'failed'))).toBe(true)
    expect(tc01.attempts[0]).toEqual({ n: 1, outcome: 'failed', message: 'The existing Item Category should contain exactly one Books - Miscellaneous' })
  })

  it('builds ids, title, one normalized spec path and build links', () => {
    expect(tc01.caseKey).toBe('wdio-jenkins:LibraryWeb_Report_DerivedElements:BCIN-152_01')
    expect(tc01.caseId).toBe(`reporteditor:2026-11-18:${tc01.caseKey}`)
    expect(tc01.title).toEqual({ value: 'creates a List from report objects and persists its grid result', source: 'console:L109' })
    expect(tc01.spec.value).toBe(DE_SPEC)
    expect(tc01.build).toEqual({ number: 23, url: URL, consoleUrl: `${URL}console`, consoleTextUrl: `${URL}consoleText`, timestamp: '2026-11-17T22:50:00Z' })
  })

  it('reads the env line, versions and test repo commit with sources', () => {
    expect(tc01.account.ciUser).toEqual({ value: 'tqmsuser', source: 'console:L45' })
    expect(tc01.account.webServerUser).toEqual({ value: 'mstr', source: 'console:L45' })
    expect(tc01.account.password).toEqual({ value: '', source: 'console:L45', secret: true })
    expect(tc01.baseUrl.value).toBe('https://mci-pq2sm-dev.hypernow.microstrategy.com/MicroStrategyLibrary/')
    expect(tc01.server.libraryVersion.value).toBe('11.6.1200.01281')
    expect(tc01.server.iServerVersion.value).toBe('11.6.1200.0104')
    expect(tc01.testRepo.commit).toEqual({ value: 'a5d9b4d4ae277c5d7945c012545f98cc5a6f95e8', source: 'console:L37' })
  })

  it('leaves spec-derived fields unresolved with a reason', () => {
    for (const path of ['account.user', 'project.guid', 'object.guid', 'actions', 'expected', 'actual']) {
      const field = path.split('.').reduce((v, k) => v[k], tc01)
      expect(isResolved(field)).toBe(false)
      expect(field.unresolved).toMatch(/\S/)
    }
    expect(tc01.account.user.unresolved).toBe('need spec source (not read yet)')
    expect(isResolved(tc01.openUrl)).toBe(false)
  })

  it('signs the normalized first message and clusters by job#build:signature', () => {
    expect(tc01.signature).toBe(signatureOf(tc01.attempts[0].message))
    expect(tc01.cluster).toBe(`LibraryWeb_Report_DerivedElements#23:${tc01.signature}`)
  })

  it('points evidence at the saved console with its sha256', () => {
    expect(tc01.evidence).toEqual([{ kind: 'console-excerpt', path: 'evidence/_consoles/LibraryWeb_Report_DerivedElements_23.txt', url: `${URL}consoleText`, sha256: sha256(text) }])
  })

  it('takes the excerpt from the TC Failed Detail entry, within 4 KB', () => {
    expect(tc01.excerpt.startsWith('  [BCIN-152_01] creates a List')).toBe(true)
    expect(tc01.excerpt).not.toContain('[BCIN-152_02]')
    expect(Buffer.byteLength(tc01.excerpt)).toBeLessThanOrEqual(4096)
    expect(tc01).toMatchObject({ signals: [], decision: null, prose: null, hand: null })
  })
})

describe('extract redacts excerpts and messages', () => {
  const text = fixture('derivedElements-23.console.txt').replace(
    '      - Failed:The existing Item Category should contain exactly one Books - Miscellaneous',
    '      - Failed:connect postgresql://dbuser:Pa55word@db.local:5432/mstr password=hunter2 failed',
  )
  const [tc01] = extract(raw(text), CONTEXT)

  it('has no secret in the excerpt or the attempt message', () => {
    expect(tc01.excerpt).toContain('postgresql://dbuser:[REDACTED]@db.local')
    expect(tc01.excerpt).not.toMatch(/Pa55word|hunter2/)
    expect(tc01.attempts[0].message).not.toMatch(/Pa55word|hunter2/)
    expect(validateCase(tc01).errors).toEqual([])
  })
})

describe('job-level NOT ASSESSED cases', () => {
  it('an unreadable console → one <job>#job case with the reason', () => {
    const cases = extract(raw(null, { consolePath: null, consoleError: 'jenkins console exited 10 <html>' }), CONTEXT)
    expect(cases.map((c) => c.tcId)).toEqual(['LibraryWeb_Report_DerivedElements#job'])
    expect(cases[0].title.unresolved).toMatch(/^console unreadable: jenkins console exited 10/)
    expect(cases[0].evidence).toEqual([])
    expect(invalid(cases)).toEqual([])
  })

  it('a console without any failed TC → one job-level case', () => {
    const cases = extract(raw('Started by timer\n+ npm install\nnpm ERR! code E401\nFinished: FAILURE'), CONTEXT)
    expect(cases.map((c) => c.tcId)).toEqual(['LibraryWeb_Report_DerivedElements#job'])
    expect(cases[0].title.unresolved).toBe('console has no failed TC list')
    expect(cases[0].excerpt).toContain('npm ERR! code E401')
    expect(invalid(cases)).toEqual([])
  })

  it('a MultiJob parent without TCs names its failed children and trigger failures', () => {
    const text = 'Build ChildFail #40 completed: FAILURE\nBuild ChildOk #41 completed: SUCCESS\nFailed to trigger build of ChildX\nFinished: FAILURE'
    const [job] = extract(raw(text), CONTEXT)
    expect(job.title.unresolved).toBe('MultiJob parent: failed children ChildFail #40; trigger failure at console:L3')
    expect(validateCase(job).errors).toEqual([])
  })

  it('a FAILED in chrome spec with no TC list (worker crash) → TC cases plus a job-level case naming the spec', () => {
    const crashed = 'FAILED in chrome - file:///specs/regression/reportEditor/ReportEditor_crash.spec.js (2 retries)'
    const text = fixture('derivedElements-23.console.txt').replace('Failed Spec Files:', `[0-2] FATAL ERROR: JavaScript heap out of memory\n[0-2] ${crashed}\nFailed Spec Files:`)
    const cases = extract(raw(text), CONTEXT)
    const job = cases.at(-1)
    expect(cases).toHaveLength(9)
    expect(job.tcId).toBe('LibraryWeb_Report_DerivedElements#job')
    expect(job.title.unresolved).toMatch(/ReportEditor_crash\.spec\.js FAILED in chrome with no TC list/)
    expect(job.spec.value).toBe('tests/wdio/specs/regression/reportEditor/ReportEditor_crash.spec.js')
    expect(job.excerpt).toContain('heap out of memory')
    expect(invalid(cases)).toEqual([])
  })
})

describe('extract on every committed console fixture', () => {
  const files = readdirSync(FIXTURES).filter((f) => f.endsWith('.console.txt'))
  it.each(files)('%s yields valid TC cases', (file) => {
    const cases = extract(raw(fixture(file)), CONTEXT)
    expect(cases.length).toBeGreaterThan(0)
    expect(cases.some((c) => !c.tcId.endsWith('#job'))).toBe(true)
    expect(invalid(cases)).toEqual([])
  })
})
