// Temp git origin on m2021 with refs/remotes/origin/m2021. Tests inject this
// as WEB_DOSSIER_ROOT so authoring never touches Documents web-dossier.
import { execFileSync } from 'node:child_process'
import { mkdirSync, mkdtempSync, realpathSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

const LIVE_WEB_DOSSIER = '/Users/xuyin/Documents/Repository/web-dossier'

// MEASURED, not guessed. Same bound as lib/run-trace/tests/paths.test.mjs
// (4000 is 2.7x the worst-case git child under 6x load).
// Derivation: docs/handoffs/2026-07-30-unbounded-exec-bounds.md.
const GIT_TIMEOUT_MS = 4000

export function git(cwd, ...args) {
  return execFileSync('git', args, { cwd, encoding: 'utf8', timeout: GIT_TIMEOUT_MS }).trim()
}

const assertNotLive = (path) => {
  if (path === LIVE_WEB_DOSSIER || path.startsWith(`${LIVE_WEB_DOSSIER}/`)) {
    throw new Error(`fixture must not touch ${LIVE_WEB_DOSSIER}`)
  }
}

export function snapshotOrigin(cwd) {
  return {
    head: git(cwd, 'rev-parse', 'HEAD'),
    branch: git(cwd, 'branch', '--show-current'),
  }
}

export function listedWorktrees(cwd) {
  return git(cwd, 'worktree', 'list', '--porcelain')
    .split('\n')
    .filter((line) => line.startsWith('worktree '))
    .map((line) => line.slice('worktree '.length))
}

/** Build a temp repo on m2021 with origin/m2021 pointing at that commit. */
export function createGitOrigin(prefix = 'qa-wdio-origin-') {
  const sandbox = realpathSync(mkdtempSync(join(tmpdir(), prefix)))
  const originRoot = join(sandbox, 'origin')
  const worktreePath = join(sandbox, 'wt')
  assertNotLive(sandbox)
  assertNotLive(originRoot)
  assertNotLive(worktreePath)
  mkdirSync(originRoot)
  git(originRoot, 'init', '-q', '-b', 'm2021')
  git(originRoot, 'config', 'user.email', 'test@example.com')
  git(originRoot, 'config', 'user.name', 'Test')
  git(originRoot, 'config', 'commit.gpgsign', 'false')
  writeFileSync(join(originRoot, 'README'), 'origin\n')
  git(originRoot, 'add', '-A')
  git(originRoot, 'commit', '-qm', 'init')
  const head = git(originRoot, 'rev-parse', 'HEAD')
  git(originRoot, 'update-ref', 'refs/remotes/origin/m2021', head)
  return {
    sandbox,
    originRoot: realpathSync(originRoot),
    worktreePath,
    ...snapshotOrigin(originRoot),
  }
}

export function seedHookStatusInstaller(originRoot) {
  const policyDir = join(originRoot, 'tests/wdio/scripts/spec-architecture')
  mkdirSync(policyDir, { recursive: true })
  writeFileSync(join(policyDir, 'installHook.mjs'), `#!/usr/bin/env node
import { join } from 'node:path'
const hook = join(process.cwd(), '.git', 'hooks', 'pre-commit')
process.stdout.write(JSON.stringify({
  ok: true,
  status: 'installed',
  hook,
  backup: hook + '.wdio-spec-architecture-backup',
}) + '\\n')
`)
  writeFileSync(join(policyDir, 'check.mjs'), `#!/usr/bin/env node
import { createHash } from 'node:crypto'
import { readFileSync } from 'node:fs'
const args = process.argv.slice(2)
const specs = args.flatMap((arg, index) => arg === '--spec' ? [args[index + 1]] : [])
const files = specs.map((path) => ({
  path,
  sha256: createHash('sha256').update(readFileSync(path)).digest('hex'),
}))
process.stdout.write(JSON.stringify({
  schemaVersion: 'wdio-spec-architecture/v1',
  ok: true,
  issues: [],
  files,
  sourceMode: 'worktree',
}) + '\\n')
`)
  git(originRoot, 'add', '-A')
  git(originRoot, 'commit', '-qm', 'policy fixture')
  const head = git(originRoot, 'rev-parse', 'HEAD')
  git(originRoot, 'update-ref', 'refs/remotes/origin/m2021', head)
  return head
}
