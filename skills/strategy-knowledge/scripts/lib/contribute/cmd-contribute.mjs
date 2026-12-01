#!/usr/bin/env node
// CLI command: contribute [--dry-run]
// Opens a PR with the main checkout's unshared knowledge/ changes, with the
// configured owner as reviewer. The user's checkout is never touched: the
// commit is built in a temporary worktree from origin/main and removed after.
//
// Exit: 0 done / nothing to do / dry run; 1 refused (secret, no reviewer) or failed.

import { readFileSync, existsSync, mkdtempSync, mkdirSync, copyFileSync, rmSync, lstatSync } from 'node:fs'
import { join, dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { tmpdir } from 'node:os'
import { spawnSync } from 'node:child_process'
import { resolveMainRepoRoot } from '../../../../../lib/run-trace/paths.mjs'
import { isMainModule } from '../../../../../lib/isMainModule.mjs'
import { hasSourceSecrets } from '../ingest/sourceSecrets.mjs'
import { parsePorcelain, branchName, planContribution, prTitle, prBody } from './contributePlan.mjs'

const CONFIG = 'skills/strategy-knowledge/config/knowledge-contribute.json'

const sh = (cmd, args, cwd) => {
  const r = spawnSync(cmd, args, { cwd, encoding: 'utf8' })
  if (r.status !== 0) throw new Error(`${cmd} ${args.slice(0, 2).join(' ')} failed: ${(r.stderr || r.stdout).trim()}`)
  return r.stdout.trim()
}
const git = (cwd, ...args) => sh('git', args, cwd)

const readReviewers = (root) => {
  const path = join(root, CONFIG)
  return existsSync(path) ? JSON.parse(readFileSync(path, 'utf8')).reviewers ?? [] : []
}

const pendingFiles = (root) =>
  parsePorcelain(spawnSync('git', ['status', '--porcelain', '-z', '--untracked-files=all', '--', 'knowledge/'],
    { cwd: root, encoding: 'utf8' }).stdout ?? '')

// The main checkout of the qa-skills install this file belongs to — never cwd,
// so running from another repo can never open a PR against that repo.
const SKILL_ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '../../..')
const resolveRoot = (env) =>
  env.QA_SKILLS_MAIN_ROOT || resolveMainRepoRoot({ cwd: SKILL_ROOT, env })
const isQaSkillsCheckout = (root) => existsSync(join(root, CONFIG))

// A symlink would be copied as its target's bytes; refuse it like a secret.
const isSymlink = (root, p) => lstatSync(join(root, p)).isSymbolicLink()

// `git var GIT_AUTHOR_IDENT` honours GIT_AUTHOR_NAME as well as user.name.
const userName = (root) =>
  (spawnSync('git', ['var', 'GIT_AUTHOR_IDENT'], { cwd: root, encoding: 'utf8' }).stdout ?? '')
    .split('<')[0].trim() || 'user'

const stageInWorktree = (root, wt, plan) => {
  plan.copy.forEach((p) => {
    mkdirSync(dirname(join(wt, p)), { recursive: true })
    copyFileSync(join(root, p), join(wt, p))
  })
  plan.remove.forEach((p) => rmSync(join(wt, p), { force: true }))
  git(wt, 'add', '-A', '--', ...plan.copy, ...plan.remove)
}

const publish = (root, plan, user) => {
  const branch = branchName(user, new Date())
  const tmp = mkdtempSync(join(tmpdir(), 'qa-knowledge-'))
  const wt = join(tmp, 'wt')
  git(root, 'fetch', '-q', 'origin', 'main')
  git(root, 'worktree', 'add', '-q', '-b', branch, wt, 'origin/main')
  try {
    stageInWorktree(root, wt, plan)
    git(wt, 'commit', '-q', '-m', prTitle(plan, user))
    git(wt, 'push', '-q', '-u', 'origin', branch)
    const reviewerArgs = plan.reviewers.flatMap((r) => ['--reviewer', r])
    return sh('gh', ['pr', 'create', '--base', 'main', '--head', branch,
      '--title', prTitle(plan, user), '--body', prBody(plan, user), ...reviewerArgs], wt)
  } finally {
    spawnSync('git', ['worktree', 'remove', '--force', wt], { cwd: root })
    spawnSync('git', ['branch', '-D', branch], { cwd: root })
    rmSync(tmp, { recursive: true, force: true })
  }
}

const report = {
  nothing: () => (console.log('Nothing to contribute: knowledge/ has no unshared changes.'), 0),
  'no-reviewer': () => (console.error(`[contribute] Refused: no reviewers in ${CONFIG}.`), 1),
  refused: (plan) => {
    console.error('[contribute] Refused: these files failed the secret scan or are symlinks (nothing was pushed):')
    plan.flagged.forEach((p) => console.error(`  - ${p}`))
    return 1
  },
}

export const main = (argv, env = process.env) => {
  const root = resolveRoot(env)
  if (!isQaSkillsCheckout(root)) {
    console.error(`[contribute] Refused: ${root} is not a qa-skills checkout (no ${CONFIG}).`)
    return 1
  }
  const files = pendingFiles(root)
  const hasSecret = (p) => isSymlink(root, p) || hasSourceSecrets(readFileSync(join(root, p), 'utf8'))
  const plan = planContribution({ files, hasSecret, reviewers: readReviewers(root) })
  if (plan.kind !== 'ready') return report[plan.kind](plan)
  if (argv.includes('--dry-run')) {
    console.log(`Would open a PR (reviewer: ${plan.reviewers.join(', ')}) with:`)
    ;[...plan.copy, ...plan.remove.map((p) => `${p} (removed)`)].forEach((p) => console.log(`  - ${p}`))
    return 0
  }
  try {
    console.log(`Opened knowledge PR: ${publish(root, plan, userName(root))}`)
    console.log('Your local files are unchanged; they will stop showing as pending once the PR is merged and you run qa-skills update.')
    return 0
  } catch (error) {
    console.error(`[contribute] Error: ${error.message}`)
    console.error('If you lack push access, push the branch to a fork and run: gh pr create --repo xuyin_mstr/qa-skills')
    return 1
  }
}

if (isMainModule(import.meta.url)) process.exitCode = main(process.argv.slice(2))
