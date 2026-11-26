// Gather of spec sources (adapter L0.4) with a fake git io at the system boundary.
import { describe, it, expect } from 'vitest'
import { createHash } from 'node:crypto'
import { readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { URL_HELPER_MODULES, gatherSpecSources, specPlan } from '../../../lib/adapters/wdio-jenkins/specSources.mjs'
import { gatherRun } from '../../../lib/adapters/wdio-jenkins/gather.mjs'
import { fixtureFiles } from './resolve/fixtureSources.mjs'

const HERE = dirname(fileURLToPath(import.meta.url))
const MENUBAR_CONSOLE = readFileSync(join(HERE, 'parse', 'fixtures', 'menubar-1031.console.txt'), 'utf8')
const SHA = '9f366312d18d45f38a38ee5ff9916a2ee7c43b8e'
const MENUBAR = 'tests/wdio/specs/regression/reportEditor/ReportEditor_menubar.spec.js'
const PROFILE = Object.freeze({ testRepo: { path: '/repo', branch: 'm2021', specRoot: 'tests/wdio' } })
const RUN = '/data/run'
const sha256 = (t) => createHash('sha256').update(t).digest('hex')

const fakeGit = ({ commits = [SHA], afterFetch = [], files = {} }) => {
  const calls = []
  const present = new Set(commits)
  return {
    calls,
    hasCommit: async (sha) => { calls.push(['hasCommit', sha]); return present.has(sha) },
    fetchBranch: async (branch) => { calls.push(['fetch', branch]); afterFetch.forEach((c) => present.add(c)); return { ok: true, error: null } },
    show: async (sha, path) => { calls.push(['show', sha, path]); return present.has(sha) ? files[path] ?? null : null },
  }
}

const ioWith = (git) => {
  const written = new Map()
  return { written, git, fs: { writeText: async (path, text) => { written.set(path, text) } } }
}

const menubarRaw = (extra = {}) => ({ job: 'LibraryWeb_Report_Menubar', source: 'ReportEditor', parent: null, build: { number: 1031, url: 'http://j/job/x/1031/', timestamp: 1, result: 'FAILURE' }, consolePath: 'evidence/_consoles/x.txt', consoleText: MENUBAR_CONSOLE, consoleError: null, ...extra })

describe('specPlan (pure)', () => {
  it('failing specs, the test-repo commit and the frame paths under specRoot', () => {
    const plan = specPlan(menubarRaw(), 'tests/wdio')
    expect(plan.commit).toBe(SHA)
    expect(plan.branch).toBe('m2021')
    expect(plan.specs).toEqual([MENUBAR])
    expect(plan.frames).toContain('tests/wdio/pageObjects/report/reportEditor/ReportMenubar.js')
    expect(plan.frames.some((p) => p.includes('node_modules'))).toBe(false)
  })

  it('an unreadable console or one without specs plans nothing', () => {
    expect(specPlan(menubarRaw({ consoleText: null }), 'tests/wdio')).toBeNull()
    expect(specPlan(menubarRaw({ consoleText: 'Finished: SUCCESS' }), 'tests/wdio')).toBeNull()
  })
})

describe('gatherSpecSources', () => {
  it('reads the spec, its imports and frame/URL-helper modules at the commit and saves them with sha256', async () => {
    const git = fakeGit({ files: fixtureFiles() })
    const io = ioWith(git)
    const [raw] = await gatherSpecSources([menubarRaw()], PROFILE, io, RUN)
    const s = raw.specSources
    expect(s).toMatchObject({ commit: SHA, sha8: '9f366312', error: null })
    expect(Object.keys(s.files).sort()).toEqual([
      'tests/wdio/constants/index.js',
      'tests/wdio/constants/report.js',
      'tests/wdio/pageObjects/library/LibraryPage.js',
      'tests/wdio/pageObjects/report/reportEditor/ReportMenubar.js',
      MENUBAR,
    ])
    const spec = s.files[MENUBAR]
    expect(spec.file).toBe(`evidence/_spec/9f366312/${MENUBAR}`)
    expect(spec.sha256).toBe(sha256(spec.text))
    expect(io.written.get(join(RUN, spec.file))).toBe(spec.text)
    expect(git.calls.some(([c]) => c === 'fetch')).toBe(false)
  })

  it('a missing commit: one fetch per run, then the retry succeeds', async () => {
    const git = fakeGit({ commits: [], afterFetch: [SHA], files: fixtureFiles() })
    const out = await gatherSpecSources([menubarRaw(), menubarRaw({ job: 'Other' })], PROFILE, ioWith(git), RUN)
    expect(git.calls.filter(([c]) => c === 'fetch')).toEqual([['fetch', 'm2021']])
    expect(out.every((r) => r.specSources.error === null && r.specSources.files[MENUBAR])).toBe(true)
  })

  it('still missing after the fetch: specSources.error names the commit; nothing is shown', async () => {
    const git = fakeGit({ commits: [], files: fixtureFiles() })
    const [raw] = await gatherSpecSources([menubarRaw()], PROFILE, ioWith(git), RUN)
    expect(raw.specSources.error).toBe('test repo commit 9f366312 not in the clone after fetch origin m2021')
    expect(git.calls.some(([c]) => c === 'show')).toBe(false)
  })

  it('a spec not at the commit is recorded as missing with the reason', async () => {
    const [raw] = await gatherSpecSources([menubarRaw()], PROFILE, ioWith(fakeGit({ files: {} })), RUN)
    expect(raw.specSources.missing[MENUBAR]).toBe(`${MENUBAR} not at commit 9f366312`)
    expect(raw.specSources.files).toEqual({})
  })

  it('imports are followed to depth 2 only, and never outside specRoot', async () => {
    const files = {
      [MENUBAR]: "import a from './a.js';\nimport x from '../../../../../src/outside.js';\nit('[TC85654] t', () => {});\n",
      'tests/wdio/specs/regression/reportEditor/a.js': "import b from './b.js';\n",
      'tests/wdio/specs/regression/reportEditor/b.js': "import c from './c.js';\n",
      'tests/wdio/specs/regression/reportEditor/c.js': 'export const c = 1;\n',
      'src/outside.js': 'export default 1;\n',
    }
    const git = fakeGit({ files })
    const [raw] = await gatherSpecSources([menubarRaw()], PROFILE, ioWith(git), RUN)
    const read = Object.keys(raw.specSources.files)
    expect(read).toContain('tests/wdio/specs/regression/reportEditor/b.js')
    expect(read).not.toContain('tests/wdio/specs/regression/reportEditor/c.js')
    expect(git.calls.some(([c, , p]) => c === 'show' && p === 'src/outside.js')).toBe(false)
  })

  it('no commit in the console: an error on specSources, no git call', async () => {
    const git = fakeGit({})
    const text = MENUBAR_CONSOLE.replace(/Checking out Revision \S+ \(refs\/remotes\/origin\/m2021\)/, '')
    const [raw] = await gatherSpecSources([menubarRaw({ consoleText: text })], PROFILE, ioWith(git), RUN)
    expect(raw.specSources.error).toBe('no test repo commit in the console (no checkout of branch m2021)')
    expect(git.calls).toEqual([])
  })
})

describe('gatherRun with io.git', () => {
  it('attaches spec sources to the gathered raws', async () => {
    const snapshot = { kind: 'JobSnapshot', source: 'ReportEditor', job: 'LibraryWeb_Report_Menubar', url: 'http://j/job/x/', state: 'failed', lastBuild: null, assessedBuild: { number: 1031, url: 'http://j/job/x/1031/', result: 'FAILURE', timestamp: 1 }, olderCompleted: false, notAssessedReason: null }
    const io = { ...ioWith(fakeGit({ files: fixtureFiles() })), jenkins: { console: async () => MENUBAR_CONSOLE, viewSnapshot: async () => ({}), build: async () => ({}) } }
    const { raws } = await gatherRun([{ job: snapshot.job, source: snapshot.source, parent: null, build: snapshot.assessedBuild }], PROFILE, io, RUN)
    expect(raws[0].specSources.files[MENUBAR]).toBeDefined()
  })
})

describe('URL-helper modules', () => {
  it('include BasePage.js, which holds openCustomAppById (SPEC-hand-check F1 shape (a))', () => {
    expect(URL_HELPER_MODULES).toEqual(['pageObjects/library/LibraryPage.js', 'pageObjects/base/BasePage.js'])
  })
})
