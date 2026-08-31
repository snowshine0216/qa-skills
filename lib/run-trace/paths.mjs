// Main-worktree-root resolution — I/O boundary (git + filesystem).
//
// GAP 0b: every previous resolver derived the output root from MODULE LOCATION
// (`resolve(SKILL_ROOT, '..', '..')`), so a skill running inside a linked
// worktree wrote its runs into that worktree's own output/ tree. Deleting the
// worktree destroyed the runs. Three worktrees hold stranded runs today.
//
// The fix is to resolve the MAIN worktree root and write there from everywhere.
//
//   git rev-parse --path-format=absolute --git-common-dir  ->  <main>/.git
//
// `--path-format=absolute` is REQUIRED: plain `--git-common-dir` answers the
// relative string '.git' from the main checkout, whose dirname is '.', which
// resolves against cwd — right by accident in the main checkout and wrong
// everywhere else. paths.test.mjs pins that trap explicitly.
//
// A standalone clone under /.grok/worktrees/ (or Codex/Claude) has its own
// .git directory, so --git-common-dir's parent is the clone. Walk
// lookupManagedSourceRepo to the recorded primary, or throw
// MAIN_ROOT_MANAGED_CHECKOUT. QA_SKILLS_MAIN_ROOT still wins unconditionally.
import { execFileSync } from 'node:child_process'
import { statSync, readFileSync, realpathSync } from 'node:fs'
import { dirname, isAbsolute, join, resolve } from 'node:path'
import { isManagedCheckout, walkManagedSource } from './managedCheckout.mjs'
import { lookupGrokSourceRepo } from './grokWorktreeSource.mjs'

const GIT_ARGS = ['rev-parse', '--path-format=absolute', '--git-common-dir']

// Every resolution path is canonicalized through realpath before it is
// returned. Without this the three paths disagree on macOS — git answers
// /private/var/... while a filesystem walk from a /var/... cwd answers
// /var/... — and two spellings of one directory are two output trees, which is
// the very stranding this module exists to prevent.
function canonical(path) {
  if (!path) return ''
  try {
    return realpathSync(path)
  } catch {
    return resolve(path)
  }
}

function defaultRunGit(cwd) {
  return execFileSync('git', GIT_ARGS, { cwd, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] })
}

function viaGit(cwd, runGit) {
  let commonDir
  try {
    commonDir = String(runGit(cwd) ?? '').trim()
  } catch {
    return ''
  }
  // A relative answer means the git in PATH predates --path-format; fall
  // through to the filesystem walk rather than resolving it against cwd.
  return commonDir && isAbsolute(commonDir) ? dirname(commonDir) : ''
}

function classifyDotGit(dotGitPath) {
  try {
    const stat = statSync(dotGitPath)
    if (stat.isDirectory()) return 'directory'
    if (stat.isFile()) return 'file'
  } catch {
    return 'absent'
  }
  return 'absent'
}

// A linked worktree's `.git` is a FILE containing `gitdir: <main>/.git/worktrees/<name>`.
// Climbing three levels off that path lands on the main worktree root.
function mainRootFromGitFile(dotGitPath) {
  const raw = readFileSync(dotGitPath, 'utf8').trim()
  const match = /^gitdir:\s*(.+)$/m.exec(raw)
  if (!match) return ''
  const gitDir = isAbsolute(match[1]) ? match[1] : resolve(dirname(dotGitPath), match[1])
  return resolve(gitDir, '..', '..', '..')
}

function viaFilesystem(cwd) {
  let current = resolve(cwd)
  for (;;) {
    const dotGit = join(current, '.git')
    const kind = classifyDotGit(dotGit)
    if (kind === 'directory') return current
    if (kind === 'file') {
      const fromLink = mainRootFromGitFile(dotGit)
      if (fromLink) return fromLink
    }
    const parent = dirname(current)
    if (parent === current) return ''
    current = parent
  }
}

function hasGit(path) {
  const kind = classifyDotGit(join(path, '.git'))
  return kind === 'directory' || kind === 'file'
}

function isUsablePrimary(path) {
  if (!path || !isAbsolute(path)) return false
  if (isManagedCheckout(path) || isManagedCheckout(canonical(path))) return false
  try {
    if (!statSync(path).isDirectory()) return false
  } catch {
    return false
  }
  return hasGit(path)
}

// Linked worktree: git already named a usable primary that is not this checkout.
function isDistinctUsablePrimary(cwd, resolved) {
  return isUsablePrimary(resolved) && canonical(cwd) !== resolved
}

function isManagedSpelling(...paths) {
  return paths.some(path => path && isManagedCheckout(path))
}

function defaultLookupManagedSourceRepo(path, env) {
  return lookupGrokSourceRepo(path, { env })
}

function refuseManagedCheckout(candidate) {
  throw new Error(
    `MAIN_ROOT_MANAGED_CHECKOUT: ${candidate} is a managed clone, not the primary checkout. ` +
    'Set QA_SKILLS_MAIN_ROOT to the primary Git checkout.'
  )
}

// Resolution order: explicit absolute override (even if managed), then git,
// then a filesystem walk. A managed candidate is walked through
// `lookupManagedSourceRepo` and never accepted as the data root.
// `runGit` / `lookupManagedSourceRepo` are injectable so tests never need
// to hide git or read the live Grok DB.
export function resolveMainRepoRoot({
  cwd = process.cwd(),
  env = process.env,
  runGit = defaultRunGit,
  lookupManagedSourceRepo,
} = {}) {
  const override = String(env?.QA_SKILLS_MAIN_ROOT || '').trim()
  if (override && isAbsolute(override)) return canonical(override)

  const candidate = viaGit(cwd, runGit) || viaFilesystem(cwd)
  if (!candidate) {
    throw new Error(
      `MAIN_ROOT_UNRESOLVED: no git repository found at or above ${resolve(cwd)}. ` +
      'Set QA_SKILLS_MAIN_ROOT to the main worktree root to resolve explicitly.'
    )
  }

  const resolved = canonical(candidate)
  // Classify cwd and the pre-realpath candidate too: a symlink out of
  // /.grok/worktrees/ must not drop the managed marker and become the data root.
  if (!isManagedSpelling(cwd, candidate, resolved)) return resolved
  if (isDistinctUsablePrimary(cwd, resolved)) return resolved

  const lookup = lookupManagedSourceRepo ?? (path => defaultLookupManagedSourceRepo(path, env))
  const managedKeys = [...new Set([resolved, candidate, cwd].filter(path => path && isManagedCheckout(path)))]
  for (const key of managedKeys) {
    const walked = walkManagedSource(key, lookup)
    if (isUsablePrimary(walked)) return canonical(walked)
  }

  refuseManagedCheckout(resolved)
}
