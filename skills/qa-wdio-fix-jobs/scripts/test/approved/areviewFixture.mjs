// A data root for the approved-draft verbs (ADR 0055, SPEC-actions "Clarified in F5"): everything a verb acts on is
// derived from the caseId, so the fixture builds what the derivation reads: a web-dossier checkout with a local bare
// origin (branch m2021, the fixture checker and a worktree-aware hook installer, a gitignored tests/wdio/node_modules),
// a profiles folder (test seam, honoured under AUTOMATION_REVIEW_TEST_SEAMS=1) naming that checkout, and the run
// folder of the case (run.json, the case file, the redacted console with the base URL and the tester).
import { execFileSync, spawnSync } from 'node:child_process'
import { mkdirSync, mkdtempSync, readFileSync, realpathSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join, resolve } from 'node:path'
import { fixDirOf, fixWorktreeOf } from '../../../../../lib/qa-review/fixLayout.mjs'
import { slug } from '../../../../../lib/qa-review/ids.mjs'
import { BASH_TIMEOUT_MS, SMALL_BINARY_TIMEOUT_MS } from '../../../../../test-support/childTimeouts.mjs'
import { CHECKER, INSTALLER, OWNER, OWNER_SOURCE, SPEC, authorization, checkerSource, evidence } from '../validation/fixture.mjs'

export const CASE = 'afternoon:2026-11-19:wdio-jenkins:Menubar:TC_FIX_01'
export const CASE_KEY = 'wdio-jenkins:Menubar:TC_FIX_01'
export const BRANCH = 'areview/afternoon/Menubar-TC_FIX_01'
const RUN_SCRIPT = resolve('skills/qa-wdio-fix-jobs/scripts/run.sh')

// The hook marker lives in the common git dir, so the fix worktree (a linked worktree) sees the checkout's hook.
// FAKE_REPO_ENV (test seam; FAKE_* pass the scrubbed environment only under the test seams): the installer writes
// the names of its environment variables there.
const installerSource = `#!/usr/bin/env node
import { execFileSync } from 'node:child_process'
import { existsSync, writeFileSync } from 'node:fs'
import { join, resolve } from 'node:path'
const common = resolve(execFileSync('git', ['rev-parse', '--git-common-dir'], { encoding: 'utf8' }).trim())
const marker = join(common, 'fix-hook-installed')
if (process.env.FAKE_REPO_ENV) writeFileSync(process.env.FAKE_REPO_ENV, JSON.stringify(Object.keys(process.env).sort()))
if (process.argv[2] === '--install') writeFileSync(marker, 'installed')
const ok = existsSync(marker)
console.log(JSON.stringify({ ok, status: ok ? 'installed' : 'missing', hook: join(common, 'hooks', 'pre-commit'), backup: join(common, 'hooks', 'pre-commit.bak') }))
process.exitCode = ok ? 0 : 3
`

export const git = (cwd, args) => execFileSync('git', args, { cwd, encoding: 'utf8', timeout: SMALL_BINARY_TIMEOUT_MS }).trim()
const write = (path, text) => {
  mkdirSync(dirname(path), { recursive: true })
  writeFileSync(path, text)
}

const makeCheckout = (root) => {
  const origin = join(root, 'origin.git')
  const repo = join(root, 'web-dossier')
  git(root, ['init', '-q', '--bare', '-b', 'm2021', origin])
  git(root, ['clone', '-q', origin, repo])
  git(repo, ['config', 'user.email', 'qa@example.test'])
  git(repo, ['config', 'user.name', 'QA'])
  write(join(repo, SPEC), 'editor.existingMethod()\n')
  write(join(repo, OWNER), OWNER_SOURCE)
  write(join(repo, CHECKER), checkerSource)
  write(join(repo, INSTALLER), installerSource)
  write(join(repo, 'tests', 'wdio', '.gitignore'), '/node_modules/\n')
  git(repo, ['add', '.'])
  git(repo, ['commit', '-qm', 'base'])
  git(repo, ['push', '-q', 'origin', 'HEAD:m2021'])
  write(join(repo, 'tests', 'wdio', 'node_modules', 'wdio', 'index.js'), 'export {}\n')
  writeFileSync(join(repo, '.git', 'fix-hook-installed'), 'installed')
  return { origin, repo }
}

const makeRun = (root) => {
  const runDir = join(root, 'output', 'automation-review', 'afternoon', '2026-11-19')
  write(join(runDir, 'run.json'), JSON.stringify({ apiVersion: 'automation-review/v1', runId: 'afternoon:2026-11-19', profile: 'afternoon', state: 'handed-off' }))
  write(join(runDir, 'cases', `${slug(CASE)}.json`), JSON.stringify({ caseId: CASE, caseKey: CASE_KEY, tcId: 'TC_FIX_01', job: 'Menubar', build: { number: 812 } }))
  write(join(runDir, 'evidence', '_consoles', 'Menubar_812.redacted.txt'),
    'npm run regression -- --baseUrl=https://env.example/MicroStrategyLibrary/ --params.credentials.username=tester_auto --params.credentials.password=[REDACTED]\n')
  return runDir
}

export function createAreviewFixture() {
  const root = realpathSync(mkdtempSync(join(tmpdir(), 'fix-approved-')))
  const { origin, repo } = makeCheckout(root)
  write(join(root, 'profiles', 'afternoon.json'), JSON.stringify({ id: 'afternoon', ci: 'web_dossier_ci', testRepo: { path: repo, branch: 'm2021', specRoot: 'tests/wdio' } }))
  const runDir = makeRun(root)
  const env = { ...process.env, QA_SKILLS_MAIN_ROOT: root, AUTOMATION_REVIEW_TEST_SEAMS: '1', AUTOMATION_REVIEW_TEST_PROFILES_DIR: join(root, 'profiles') }
  delete env.AUTOMATION_REVIEW_SESSION_CASE
  return { root, origin, repo, runDir, env, caseId: CASE, fixDir: fixDirOf(runDir, CASE), worktree: fixWorktreeOf(root, 'afternoon', CASE_KEY) }
}

/** `run.sh <verb> --mode approved-draft --case <caseId> [extra…]` with the fixture's env (plus overrides). */
export const runApproved = (f, verb, extra = [], env = {}) => spawnSync('bash', [RUN_SCRIPT, verb, '--mode', 'approved-draft', '--case', f.caseId, ...extra], {
  cwd: resolve('.'), encoding: 'utf8', env: { ...f.env, ...env }, timeout: BASH_TIMEOUT_MS,
})

export const readJson = (path) => JSON.parse(readFileSync(path, 'utf8'))
export const writeJson = (path, value) => write(path, JSON.stringify(value))

/** The agent's part, done by hand: the plan, the reuse evidence and one edit in the worktree (after `worktree`). */
export function writeAgentWork(f, { edit = 'editor.existingMethod(); editor.verifyResult()\n', proposals = [{ kind: 'assertion', summary: 'expect the new title text' }], plan = (p) => p } = {}) {
  const { sourceRevision } = readJson(join(f.fixDir, 'work', 'worktree.json'))
  writeJson(join(f.fixDir, 'context', 'source_inventory.json'), { checkout_root: f.worktree, wdio_paths: [OWNER, SPEC] })
  writeJson(join(f.fixDir, 'context', 'page_object_reuse.json'), evidence(sourceRevision))
  write(join(f.fixDir, 'work', 'fix_plan.md'), '# Plan\n')
  write(join(f.fixDir, 'work', 'PR.md'), '## Fix plan\n\nThe page object finds the menu by its test id.\n')
  writeJson(join(f.fixDir, 'work', 'fix_plan.json'), plan({
    version: 'qa-wdio-fix-plan/v1', authorization: authorization(sourceRevision), proposals,
    approval: { mode: 'approved-draft', areview_run: f.runDir, case_id: f.caseId, approved_at: '2026-11-20T09:00:00Z' },
  }))
  write(join(f.worktree, SPEC), edit)
  return sourceRevision
}
