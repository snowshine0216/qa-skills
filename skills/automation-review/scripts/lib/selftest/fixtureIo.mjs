// Fake Jenkins and test-repo boundaries over the committed fixtures (no network, no clone), for
// `run.sh --self-test` and the pipeline tests. One ReportEditor view: a failed job and a second failed job
// (both with saved consoles), an unstable job whose console cannot be read, a green job and a disabled one.
// Every enabled job's last build has the first upstream cause ReportEditor_MultiJob_Perbuild #FIXTURE_PARENT_BUILD,
// a fixture multijob (not in the view) whose parentBuild carries FIXTURE_VERSION: that is the round
// (reporteditor@FIXTURE_VERSION). The multijob is round metadata only and never a case. Spec sources come from
// the saved commit 7989aecb.
import { readFileSync, readdirSync, statSync } from 'node:fs'
import { dirname, join, relative, sep } from 'node:path'
import { fileURLToPath } from 'node:url'

const TEST_ROOT = join(dirname(fileURLToPath(import.meta.url)), '../../test/adapters/wdio-jenkins')
const CONSOLES = join(TEST_ROOT, 'parse/fixtures')
const SPEC_SOURCES = join(TEST_ROOT, 'resolve/fixtures/7989aecb')
const J = 'http://jenkins.test:8080/job'
const TS = Date.parse('2026-11-17T22:50:00Z')

/** The review date the fixtures belong to (the self-test clock stands on it). */
export const FIXTURE_NOW = '2026-11-18T05:00:00Z'

/** The fixture round: the parent multijob, its build and its platform version. */
export const FIXTURE_PARENT = 'ReportEditor_MultiJob_Perbuild'
export const FIXTURE_PARENT_BUILD = 77
export const FIXTURE_VERSION = '11.6.1200.0167'
export const FIXTURE_ROUND_ID = `reporteditor@${FIXTURE_VERSION}`
const CAUSES = [{ upstreamProject: FIXTURE_PARENT, upstreamBuild: FIXTURE_PARENT_BUILD }]

/** Round `n` (1 = the fixture round): the parent build and the platform version it carries. A later round has a newer version. */
export const roundParams = (n = 1) => ({
  build: FIXTURE_PARENT_BUILD + n - 1,
  version: n === 1 ? FIXTURE_VERSION : `${FIXTURE_VERSION.slice(0, -4)}${String(167 + n - 1).padStart(4, '0')}`,
})

const job = (name, color, last, completed) => ({
  name, url: `${J}/${name}/`, color, buildable: true, inQueue: false,
  lastBuild: last && { number: last.n, url: `${J}/${name}/${last.n}/`, result: last.result ?? null, timestamp: TS, building: last.building === true, causes: CAUSES },
  lastCompletedBuild: completed && { number: completed.n, url: `${J}/${name}/${completed.n}/`, result: completed.result, timestamp: TS },
})

export const VIEW = Object.freeze({
  view: 'ReportEditor',
  jobs: [
    job('LibraryWeb_Report_DerivedElements', 'red', { n: 23, result: 'FAILURE' }, { n: 23, result: 'FAILURE' }),
    job('Menubar', 'red', { n: 1031, result: 'FAILURE' }, { n: 1031, result: 'FAILURE' }),
    job('Unreadable', 'yellow', { n: 5, result: 'UNSTABLE' }, { n: 5, result: 'UNSTABLE' }),
    job('Green', 'blue', { n: 9, result: 'SUCCESS' }, { n: 9, result: 'SUCCESS' }),
    job('Formatting', 'disabled', null, null),
  ],
})

const CONSOLE_FILES = Object.freeze({ LibraryWeb_Report_DerivedElements: 'derivedElements-23.console.txt', Menubar: 'menubar-1031.console.txt' })

const viewOfRound = (view, n) => (n === 1 ? view : {
  ...view,
  jobs: view.jobs.map((j) => (j.lastBuild ? { ...j, lastBuild: { ...j.lastBuild, causes: [{ upstreamProject: FIXTURE_PARENT, upstreamBuild: roundParams(n).build }] } } : j)),
})

/** `round` (default 1): which multijob build the view's jobs point at, so a test can run a second, newer round. `view` replaces VIEW. */
export const fakeJenkins = ({ round = 1, view = VIEW } = {}) => ({
  viewSnapshot: async () => viewOfRound(view, round),
  console: async (name, n) => {
    const file = CONSOLE_FILES[name]
    if (file) return readFileSync(join(CONSOLES, file), 'utf8')
    throw new Error(`jenkins console ${name}#${n} failed (exit 10)`)
  },
  build: async () => { throw new Error('not expected') },
  // The fixture multijob: the round's parent build and its platform version (no other parameter is returned).
  parentBuild: async (name, n) => {
    const p = roundParams(round)
    if (name === FIXTURE_PARENT && n === p.build) return { number: n, building: false, timestamp: TS, result: 'FAILURE', platformVersion: p.version }
    throw Object.assign(new Error(`jenkins status ${name}#${n} failed (HTTP 404)`), { kind: 'http', httpStatus: 404 })
  },
  recentBuilds: async (name, limit = 10) => recentOf(view, name).slice(0, limit),
})

// A job's last builds as io.jenkins.recentBuilds returns them: here only its lastBuild, with no causes.
const recentOf = (view, name) => {
  const last = view.jobs.find((j) => j.name === name)?.lastBuild
  return last ? [{ number: last.number, building: last.building, result: last.result, timestamp: last.timestamp, causes: last.causes }] : []
}

const walk = (dir) => readdirSync(dir).flatMap((name) => {
  const path = join(dir, name)
  return statSync(path).isDirectory() ? walk(path) : [path]
})

// Saved as <repo path>[.txt] (a .txt suffix keeps spec files out of the repo's own test globs).
const specFiles = () =>
  Object.fromEntries(walk(SPEC_SOURCES).map((p) => [relative(SPEC_SOURCES, p).split(sep).join('/').replace(/\.txt$/, ''), readFileSync(p, 'utf8')]))

export const fakeGit = () => {
  const files = specFiles()
  return { hasCommit: async () => true, fetchBranch: async () => ({ ok: true }), show: async (sha, path) => files[path] ?? null }
}
