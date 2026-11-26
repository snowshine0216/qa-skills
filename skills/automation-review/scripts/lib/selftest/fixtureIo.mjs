// Fake Jenkins and test-repo boundaries over the committed fixtures (no network, no clone), for
// `run.sh --self-test` and the pipeline tests. One ReportEditor view: a failed job and a running
// job whose last completed build failed (both with saved consoles), an unstable job whose console
// cannot be read, a green job and a disabled one. Spec sources come from the saved commit 7989aecb.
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

const job = (name, color, last, completed) => ({
  name, url: `${J}/${name}/`, color, buildable: true,
  lastBuild: last && { number: last.n, url: `${J}/${name}/${last.n}/`, result: last.result ?? null, timestamp: TS, building: last.building === true },
  lastCompletedBuild: completed && { number: completed.n, url: `${J}/${name}/${completed.n}/`, result: completed.result, timestamp: TS },
})

export const VIEW = Object.freeze({
  view: 'ReportEditor',
  jobs: [
    job('LibraryWeb_Report_DerivedElements', 'red', { n: 23, result: 'FAILURE' }, { n: 23, result: 'FAILURE' }),
    job('Menubar', 'red_anime', { n: 1032, building: true }, { n: 1031, result: 'FAILURE' }),
    job('Unreadable', 'yellow', { n: 5, result: 'UNSTABLE' }, { n: 5, result: 'UNSTABLE' }),
    job('Green', 'blue', { n: 9, result: 'SUCCESS' }, { n: 9, result: 'SUCCESS' }),
    job('Formatting', 'disabled', null, null),
  ],
})

const CONSOLE_FILES = Object.freeze({ LibraryWeb_Report_DerivedElements: 'derivedElements-23.console.txt', Menubar: 'menubar-1031.console.txt' })

export const fakeJenkins = () => ({
  viewSnapshot: async () => VIEW,
  console: async (name, n) => {
    const file = CONSOLE_FILES[name]
    if (file) return readFileSync(join(CONSOLES, file), 'utf8')
    throw new Error(`jenkins console ${name}#${n} failed (exit 10)`)
  },
  build: async () => { throw new Error('not expected') },
  // The fixture view has no upstream causes, so it names no parent multijob: any parent read is a 404.
  parentBuild: async (name, n) => {
    throw Object.assign(new Error(`jenkins status ${name}#${n} failed (HTTP 404)`), { kind: 'http', httpStatus: 404 })
  },
  recentBuilds: async (name, limit = 10) => recentOf(name).slice(0, limit),
})

// A job's last builds as io.jenkins.recentBuilds returns them: here only its lastBuild, with no causes.
const recentOf = (name) => {
  const last = VIEW.jobs.find((j) => j.name === name)?.lastBuild
  return last ? [{ number: last.number, building: last.building, result: last.result, timestamp: last.timestamp, causes: [] }] : []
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
