// Fake Jenkins + spec-source boundary for pipeline tests of run / resume (temp data root).
import { readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { fixtureFiles } from '../adapters/wdio-jenkins/resolve/fixtureSources.mjs'

const FIXTURES = join(dirname(fileURLToPath(import.meta.url)), '../adapters/wdio-jenkins/parse/fixtures')
const fixture = (name) => readFileSync(join(FIXTURES, name), 'utf8')
const J = 'http://jenkins.test:8080/job'
const TS = Date.parse('2026-11-17T22:50:00Z')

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

export const fakeJenkins = () => ({
  viewSnapshot: async () => VIEW,
  console: async (name) => {
    if (name === 'LibraryWeb_Report_DerivedElements') return fixture('derivedElements-23.console.txt')
    if (name === 'Menubar') return fixture('menubar-1031.console.txt')
    throw new Error('jenkins console Unreadable#5 failed (exit 10)')
  },
  build: async () => { throw new Error('not expected') },
})

const fakeGit = () => {
  const files = fixtureFiles()
  return { hasCommit: async () => true, fetchBranch: async () => ({ ok: true }), show: async (sha, path) => files[path] ?? null }
}

/** runCommand / resumeCommand deps for a temp data root (`root`); `env` is merged in. */
export const pipelineDeps = (root, env = {}) => ({
  // Publish copies go under the temp root, never the real ~/Work.
  env: { QA_SKILLS_MAIN_ROOT: root, AUTOMATION_REVIEW_PUBLISH_DIR: join(root, 'publish'), ...env },
  now: () => new Date('2026-11-18T05:00:00Z'),
  home: '/Users/u',
  makeJenkinsIo: () => fakeJenkins(),
  makeGitIo: () => fakeGit(),
})

export const runDirOf = (root) => join(root, 'output/automation-review/reporteditor/2026-11-18')
