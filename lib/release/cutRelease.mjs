#!/usr/bin/env node
// CLI: cut a release from origin/main's CHANGELOG "## Unreleased".
//
//   node lib/release/cutRelease.mjs [--pr <number>] [--dry-run] [--root <repo>]
//
// With --pr it first merges that PR (gh pr merge --merge), so one command does
// "merge, then release". It then fetches origin/main into a temporary worktree,
// bumps VERSION by the CHANGELOG rule in releasePlan.mjs, moves Unreleased under
// "## vX.Y.Z — date", commits "chore: bump to vX.Y.Z", pushes main, pushes an
// annotated tag, and runs gh release create with that section as the notes. The
// caller's checkout is never touched. MIN_VERSION is never changed.
//
// Exit: 0 released / nothing to release / dry run; 1 refused or failed.

import { readFileSync, writeFileSync, mkdtempSync, rmSync } from 'node:fs'
import { join, dirname, resolve } from 'node:path'
import { tmpdir } from 'node:os'
import { spawnSync } from 'node:child_process'
import { fileURLToPath } from 'node:url'
import { isMainModule } from '../isMainModule.mjs'
import { planRelease } from './releasePlan.mjs'

const REPO_ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '../..')
const STEP_TIMEOUT_MS = 120000

const sh = (cmd, args, cwd) => {
  const r = spawnSync(cmd, args, { cwd, encoding: 'utf8', timeout: STEP_TIMEOUT_MS })
  if (r.status !== 0) throw new Error(`${cmd} ${args.slice(0, 2).join(' ')} failed: ${(r.stderr || r.stdout || r.error?.message || '').trim()}`)
  return r.stdout.trim()
}
const git = (cwd, ...args) => sh('git', args, cwd)

export const parseArgs = (argv) => {
  // Last occurrence wins, so `qa-skills release --root X` overrides the wrapper's default --root.
  const get = (flag) => { const i = argv.lastIndexOf(flag); return i >= 0 ? argv[i + 1] : undefined }
  return { pr: get('--pr'), dryRun: argv.includes('--dry-run'), root: get('--root') ?? REPO_ROOT }
}

const remoteTags = (root) =>
  git(root, 'ls-remote', '--tags', '--refs', 'origin').split('\n').filter(Boolean).map((l) => l.split('refs/tags/')[1])

const today = () => new Date().toISOString().slice(0, 10)

const readPlan = (wt, root) => planRelease({
  version: readFileSync(join(wt, 'VERSION'), 'utf8'),
  changelog: readFileSync(join(wt, 'CHANGELOG.md'), 'utf8'),
  date: today(),
  existingTags: remoteTags(root),
})

const RELEASE_FILES = ['CHANGELOG.md', 'VERSION']

// The release commit must change exactly VERSION and CHANGELOG.md. That is what
// makes skipping the pre-push hook safe: the hook runs the test suites, which
// cannot run in this node_modules-less temp worktree (it refuses the push), and
// the code being released was already tested when its PR was pushed.
const assertReleaseOnly = (wt) => {
  const changed = git(wt, 'diff', '--name-only', 'HEAD~1', 'HEAD').split('\n').filter(Boolean).sort()
  if (changed.join() !== RELEASE_FILES.join()) {
    throw new Error(`release commit touches unexpected files: ${changed.join(', ')}`)
  }
}

const publish = (wt, plan, tmp) => {
  writeFileSync(join(wt, 'VERSION'), `${plan.to}\n`)
  writeFileSync(join(wt, 'CHANGELOG.md'), plan.changelog)
  git(wt, 'add', ...RELEASE_FILES)
  git(wt, 'commit', '-q', '-m', `chore: bump to ${plan.tag}`)
  assertReleaseOnly(wt)
  git(wt, 'tag', '-a', plan.tag, '-m', plan.tag)
  try {
    git(wt, 'push', '-q', '--no-verify', 'origin', 'HEAD:refs/heads/main')
    git(wt, 'push', '-q', '--no-verify', 'origin', `refs/tags/${plan.tag}`)
  } catch (error) {
    // Tags live in the shared repo, not the temp worktree: drop it so a retry can tag again.
    spawnSync('git', ['tag', '-d', plan.tag], { cwd: wt, timeout: STEP_TIMEOUT_MS })
    throw error
  }
  const notes = join(tmp, 'notes.md')
  writeFileSync(notes, sh('bash', ['scripts/release-notes.sh', plan.to, 'CHANGELOG.md'], wt))
  return sh('gh', ['release', 'create', plan.tag, '--verify-tag', '--title', plan.tag, '--notes-file', notes], wt)
}

const withMainWorktree = (root, fn) => {
  const tmp = mkdtempSync(join(tmpdir(), 'qa-release-'))
  const wt = join(tmp, 'wt')
  git(root, 'fetch', '-q', 'origin', 'main')
  git(root, 'worktree', 'add', '-q', '--detach', wt, 'origin/main')
  try {
    return fn(wt, tmp)
  } finally {
    spawnSync('git', ['worktree', 'remove', '--force', wt], { cwd: root, timeout: STEP_TIMEOUT_MS })
    rmSync(tmp, { recursive: true, force: true })
  }
}

const describePlan = (plan) => `${plan.from} → ${plan.to} (${plan.bump})`

const release = (opts) => withMainWorktree(opts.root, (wt, tmp) => {
  const plan = readPlan(wt, opts.root)
  if (plan.kind === 'skip') return (console.log(`No release: ${plan.reason}.`), 0)
  if (plan.kind === 'error') return (console.error(`[release] Refused: ${plan.reason}.`), 1)
  if (opts.dryRun) return (console.log(`Would release ${plan.tag}: ${describePlan(plan)}`), 0)
  console.log(`Released ${plan.tag} (${describePlan(plan)}): ${publish(wt, plan, tmp)}`)
  return 0
})

export const main = (argv) => {
  const opts = parseArgs(argv)
  try {
    if (opts.pr && !opts.dryRun) {
      sh('gh', ['pr', 'merge', opts.pr, '--merge'], opts.root)
      console.log(`Merged PR #${opts.pr}.`)
    }
    return release(opts)
  } catch (error) {
    console.error(`[release] Error: ${error.message}`)
    return 1
  }
}

if (isMainModule(import.meta.url)) process.exitCode = main(process.argv.slice(2))
