import { describe, it, expect } from 'vitest'
import { readFileSync, readdirSync } from 'node:fs'
import { createHash } from 'node:crypto'
import { join, dirname } from 'node:path'
import { fileURLToPath } from 'node:url'
import { extract } from '../../../lib/adapters/wdio-jenkins/extract.mjs'
import { signatureOf } from '../../../lib/adapters/wdio-jenkins/signature.mjs'
import { redactConsoleText } from '../../../lib/adapters/wdio-jenkins/excerpt.mjs'
import { validateCase, isResolved, GUID_PATTERN } from '../../../../../../lib/qa-review/index.mjs'
import { fixtureSpecSources } from './resolve/fixtureSources.mjs'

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
    expect(tc01.account.password).toEqual({ value: '', source: 'derived:account.ciPassword', secret: true })
    expect(tc01.baseUrl.value).toBe('https://mci-pq2sm-dev.hypernow.microstrategy.com/MicroStrategyLibrary/')
    expect(tc01.server.libraryVersion.value).toBe('11.6.1200.01281')
    expect(tc01.server.iServerVersion.value).toBe('11.6.1200.0104')
    expect(tc01.testRepo.commit).toEqual({ value: 'a5d9b4d4ae277c5d7945c012545f98cc5a6f95e8', source: 'console:L37' })
  })

  it('reads the test repo remote of the m2021 checkout, not the config repo remote', () => {
    expect(tc01.testRepo.repo).toEqual({ value: 'git@github.com:mstr-kiai/web-dossier.git', source: 'console:L33' })
  })

  it('takes actual from the last attempt\'s first failure message', () => {
    expect(tc01.actual).toEqual({ value: 'The existing Item Category should contain exactly one Books - Miscellaneous', source: 'console:L127' })
  })

  it('leaves spec-derived fields unresolved with a reason', () => {
    for (const path of ['account.user', 'project.guid', 'object.guid', 'actions', 'expected']) {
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

  it('points evidence at the redacted console copy with its sha256, never the raw console', () => {
    expect(tc01.evidence).toEqual([{ kind: 'console-excerpt', path: 'evidence/_consoles/LibraryWeb_Report_DerivedElements_23.redacted.txt', url: `${URL}consoleText`, sha256: sha256(redactConsoleText(text)) }])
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

describe('extract redacts the test repo remote and keeps actual free of placeholders', () => {
  const base = fixture('derivedElements-23.console.txt')

  it('drops credentials embedded in the remote URL', () => {
    const text = base
      .replace(' > git config remote.origin.url git@github.com:mstr-kiai/web-dossier.git', ' > git config remote.origin.url https://bot:s3cr3t@github.com/mstr-kiai/web-dossier.git')
      .replace('Fetching upstream changes from git@github.com:mstr-kiai/web-dossier.git', 'Fetching upstream changes from https://bot:s3cr3t@github.com/mstr-kiai/web-dossier.git')
    const [tc01] = extract(raw(text), CONTEXT)
    expect(tc01.testRepo.repo).toEqual({ value: 'https://github.com/mstr-kiai/web-dossier.git', source: 'console:L33' })
    expect(JSON.stringify(tc01.testRepo)).not.toContain('s3cr3t')
    expect(validateCase(tc01).errors).toEqual([])
  })

  it('leaves the remote unresolved with a reason when the checkout block has no remote line', () => {
    const text = base.split('\n').map((t, i) => (i >= 31 && i <= 35 ? '... (trimmed) ...' : t)).join('\n')
    const [tc01] = extract(raw(text), CONTEXT)
    expect(tc01.testRepo.repo).toEqual({ unresolved: 'no git remote line before the m2021 checkout at console:L37' })
  })

  it('an angle-bracket token in the failure message does not become a placeholder in actual', () => {
    const text = base.replaceAll(
      '      - Failed:The existing Item Category should contain exactly one Books - Miscellaneous',
      '      - Failed:Expected <div> to be displayed at UserContext.<anonymous>',
    )
    const [tc01] = extract(raw(text), CONTEXT)
    // A console-sourced Field is quoted text: the contract exempts it from the placeholder rule (T10b review).
    expect(tc01.actual.value).toBe('Expected <div> to be displayed at UserContext.<anonymous>')
    expect(tc01.attempts[0].message).toBe('Expected <div> to be displayed at UserContext.<anonymous>')
    expect(validateCase(tc01).errors).toEqual([])
  })

  it('keeps actual unresolved when the last attempt has no message', () => {
    const text = base.replace(/^ {6}- Failed:.*$/gm, '')
    const [tc01] = extract(raw(text), CONTEXT)
    expect(tc01.actual).toEqual({ unresolved: 'not extracted yet (judgment)' })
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

describe('extract on ReportFilter_Transitions #24 (spec crashed on heap, TCs from live reporter lines)', () => {
  const RFT_URL = 'http://jenkins.test:8080/job/LibraryWeb_Report_ReportFilter_Transitions/24/'
  const PROMPTS = 'tests/wdio/specs/regression/reportEditor/reportFilterTransitions/ReportEditor_filterPrompts.spec.js'
  const MSG = 'Error: Can\'t call $ on element with selector "#mstrdossierPromptEditor, .mstrPromptEditor" because element wasn\'t found'
  const rft = (text) =>
    raw(text, {
      job: 'LibraryWeb_Report_ReportFilter_Transitions',
      build: { number: 24, url: RFT_URL, timestamp: Date.parse('2026-11-17T22:50:00Z'), result: 'FAILURE' },
      consolePath: 'evidence/_consoles/LibraryWeb_Report_ReportFilter_Transitions_24.txt',
    })
  const text = fixture('reportFilterTransitions-24.console.txt')
  const cases = extract(rft(text), CONTEXT)
  const [tc06, tc13] = cases
  const CRASH = 'worker crashed during this test: FATAL ERROR: Ineffective mark-compacts near heap limit Allocation failed - JavaScript heap out of memory'

  it('yields BCIN-9416_06 (❌) and BCIN-9416_13 (cut by the crash) as TC cases, no job-level case, not _08', () => {
    expect(cases.map((c) => c.tcId)).toEqual(['BCIN-9416_06', 'BCIN-9416_13'])
    expect(invalid(cases)).toEqual([])
  })

  it('gives BCIN-9416_13 one failed attempt per crash, with the FATAL ERROR line as message', () => {
    expect(tc13.title.source).toBe('console:L125')
    expect(tc13.spec).toEqual({ value: PROMPTS, source: 'console:L356' })
    expect(tc13.attempts).toEqual([1, 2, 3].map((n) => ({ n, outcome: 'failed', message: CRASH })))
    expect(tc13.actual).toEqual({ value: CRASH, source: 'console:L352' })
    expect(tc13.excerpt).toContain('👉👇 [BCIN-9416_13]')
    expect(tc13.excerpt).toContain('[0-1] FATAL ERROR: Ineffective mark-compacts')
  })

  it('carries the title, the crashed spec and three failed attempts with the message', () => {
    expect(tc06.title.value).toMatch(/^saves Month filter plus a standalone Region prompt/)
    expect(tc06.title.source).toBe('console:L60')
    expect(tc06.spec).toEqual({ value: PROMPTS, source: 'console:L356' })
    expect(tc06.attempts).toEqual([1, 2, 3].map((n) => ({ n, outcome: 'failed', message: MSG })))
    expect(tc06.signature).toBe(signatureOf(MSG))
    expect(tc06.actual).toEqual({ value: MSG, source: expect.stringMatching(/^console:L\d+$/) })
    expect(tc06.testRepo.repo).toEqual({ value: 'git@github.com:mstr-kiai/web-dossier.git', source: 'console:L4' })
  })

  it('takes a redacted excerpt of the failure lines, within 4 KB', () => {
    expect(tc06.excerpt).toContain('BCIN9416_PRIMARY_FAILURE BCIN-9416_06 Error: Can\'t call $')
    expect(tc06.excerpt).toContain('👉❌ [BCIN-9416_06]')
    expect(Buffer.byteLength(tc06.excerpt)).toBeLessThanOrEqual(4096)
  })

  it('keeps the job-level case when the crashed spec has no failed or crash-cut TC in the live lines', () => {
    const noFail = text
      .replaceAll('👉❌ [BCIN-9416_06]', '👉✅ [BCIN-9416_06]')
      .replaceAll('[BCIN-9416_06] saves Month', 'saves Month')
      .replace(/^(\[0-1\] )👉👇 (\[BCIN-9416_13\].*)$/gm, '$&\n$1👉✅ $2')
    const out = extract(rft(noFail), CONTEXT)
    expect(out.map((c) => c.tcId)).toEqual(['LibraryWeb_Report_ReportFilter_Transitions#job'])
    expect(out[0].title.unresolved).toMatch(/ReportEditor_filterPrompts\.spec\.js FAILED in chrome with no TC list/)
  })
})

describe('extract on a mixed console: Failed Detail for one spec, another spec crashed', () => {
  const crashSpec = 'file:///specs/regression/reportEditor/ReportEditor_crash.spec.js'
  const live = [
    `[0-5] RUNNING in chrome - ${crashSpec}`,
    '[0-5] 👉👇 [BCIN-777_01] opens the crashing report',
    '[0-5] X_PRIMARY_FAILURE BCIN-777_01 Error: boom',
    '[0-5] 👉❌ [BCIN-777_01] opens the crashing report',
    '[0-5] FATAL ERROR: JavaScript heap out of memory',
    `[0-5] FAILED in chrome - ${crashSpec} (2 retries)`,
  ].join('\n')
  const text = fixture('derivedElements-23.console.txt').replace('Failed Spec Files:', `${live}\nFailed Spec Files:`)
  const cases = extract(raw(text), CONTEXT)

  it('gives TC cases for both specs and no job-level case', () => {
    expect(cases.map((c) => c.tcId)).toEqual([...['01', '02', '03', '04', '05', '06', '10', '11'].map((s) => `BCIN-152_${s}`), 'BCIN-777_01'])
    expect(invalid(cases)).toEqual([])
  })

  it('the crashed spec TC carries its spec and message', () => {
    const tc = cases.at(-1)
    expect(tc.spec.value).toBe('tests/wdio/specs/regression/reportEditor/ReportEditor_crash.spec.js')
    expect(tc.attempts).toEqual([{ n: 1, outcome: 'failed', message: 'Error: boom' }])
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

describe('extract with spec sources (T9)', () => {
  const MENUBAR = 'tests/wdio/specs/regression/reportEditor/ReportEditor_menubar.spec.js'
  const BASE = 'https://mci-pq2sm-dev.hypernow.microstrategy.com/MicroStrategyLibrary/'
  const menubarRaw = (specSources) => raw(fixture('menubar-1031.console.txt'), {
    job: 'LibraryWeb_Report_Menubar',
    consolePath: 'evidence/_consoles/LibraryWeb_Report_Menubar_1031.txt',
    specSources,
  })

  it('fills account, project, open URL, actions and expected from the spec, and the case validates', () => {
    const cases = extract(menubarRaw(fixtureSpecSources()), CONTEXT)
    const tc = cases.find((c) => c.tcId === 'TC85654')
    expect(tc.spec.value).toBe(MENUBAR)
    expect(tc.account.user).toEqual({ value: 'tqmsuser', source: 'constant:report.reportUser.username' })
    expect(tc.account.password).toEqual({ value: '', source: 'constant:report.reportUser.password', secret: true })
    expect(tc.project.guid).toEqual({ value: 'B628A31F11E7BD953EAE0080EF0583BD', source: 'spec:tests/wdio/pageObjects/library/LibraryPage.js@7989aecb:L31' })
    expect(tc.openUrl).toEqual({ value: `${BASE}app/B628A31F11E7BD953EAE0080EF0583BD/05B202B9999F4C1AB960DA6208CADF3D/K53--K46/edit?isNew=true&continue`, source: `spec:${MENUBAR}@7989aecb:L38` })
    expect(tc.actions.value).toContain("reportMenubar.clickMenuItem('File')")
    expect(tc.expected.value).toMatch(/^The File menu should list Close/)
    expect(tc.specRefs.itBlock).toMatchObject({ path: MENUBAR, from: 36 })
    expect(tc.specRefs.helpers.map((h) => h.fn)).toEqual(['ReportMenubar.clickMenuItem'])
    expect(tc.evidence.map((e) => e.kind)).toEqual(['console-excerpt', 'spec-source', 'spec-source'])
    expect(invalid(cases)).toEqual([])
  })

  it('GUID and placeholder rules hold on every enriched case', () => {
    const cases = extract(menubarRaw(fixtureSpecSources()), CONTEXT)
    const guids = cases.flatMap((c) => [c.project.guid, c.object.guid]).filter(isResolved).map((f) => f.value)
    expect(guids.length).toBeGreaterThan(0)
    expect(guids.every((g) => GUID_PATTERN.test(g))).toBe(true)
    expect(cases.flatMap((c) => validateCase(c).errors).filter((e) => /placeholder|GUID/.test(e))).toEqual([])
  })

  it('a commit missing after the fetch: spec fields name that reason; the console fields stay', () => {
    const error = { commit: '9f366312d18d45f38a38ee5ff9916a2ee7c43b8e', sha8: '9f366312', files: {}, missing: {}, error: 'test repo commit 9f366312 not in the clone after fetch origin m2021' }
    const tc = extract(menubarRaw(error), CONTEXT).find((c) => c.tcId === 'TC85654')
    expect(tc.object.guid).toEqual({ unresolved: 'spec source unresolved: test repo commit 9f366312 not in the clone after fetch origin m2021' })
    expect(tc.account.user.unresolved).toMatch(/^spec source unresolved/)
    expect(tc.baseUrl.value).toBe(BASE)
    expect(validateCase(tc).errors).toEqual([])
  })

  it('no spec sources gathered: the T4 reasons are unchanged', () => {
    const tc = extract(menubarRaw(undefined), CONTEXT).find((c) => c.tcId === 'TC85654')
    expect(tc.object.guid).toEqual({ unresolved: 'need spec source (not read yet)' })
    expect(tc.specRefs).toBeUndefined()
  })
})
