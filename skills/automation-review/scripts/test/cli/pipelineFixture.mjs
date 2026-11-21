// Pipeline-test deps for run / resume over a temp data root: the fake Jenkins and spec-source
// boundaries of the self-test (lib/selftest/fixtureIo.mjs), plus a pack with test-only priors.
import { readFileSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { fakeGit, fakeJenkins } from '../../lib/selftest/fixtureIo.mjs'

export { VIEW, fakeJenkins } from '../../lib/selftest/fixtureIo.mjs'

/** runCommand / resumeCommand deps for a temp data root (`root`); `env` is merged in. */
export const pipelineDeps = (root, env = {}) => ({
  // Publish copies go under the temp root, never the real ~/Work.
  env: { QA_SKILLS_MAIN_ROOT: root, AUTOMATION_REVIEW_PUBLISH_DIR: join(root, 'publish'), ...env },
  now: () => new Date('2026-11-18T05:00:00Z'),
  home: '/Users/u',
  makeJenkinsIo: () => fakeJenkins(),
  makeGitIo: () => fakeGit(),
  // F1g: `hand` refuses a run folder outside the cwd playwright-cli writes in; the temp root stands in for it.
  cwd: root,
})

export const runDirOf = (root) => join(root, 'output/automation-review/reporteditor/2026-11-18')

const PACK = join(dirname(fileURLToPath(import.meta.url)), '../../../rules/wdio-jenkins.json')

/**
 * The committed pack plus two test-only priors (written under `root`), so the stub judge sees a
 * SCRIPT and a POSSIBLE PROD prior (TC85654: open URL and account resolved by the spec sources).
 * @returns {string} the pack path
 */
export const packWithPriors = (root) => {
  const pack = JSON.parse(readFileSync(PACK, 'utf8'))
  const extra = [
    { id: 'R-TEST-PROD', family: 'prior', when: { tcIn: ['TC85654'] }, then: { prior: 'POSSIBLE PROD', terminal: false } },
    { id: 'R-TEST-SCRIPT', family: 'prior', when: { tcIn: ['BCIN-152_02'] }, then: { prior: 'SCRIPT', terminal: false } },
  ]
  const path = join(root, 'pack.json')
  writeFileSync(path, JSON.stringify({ ...pack, rules: [...pack.rules, ...extra] }))
  return path
}
