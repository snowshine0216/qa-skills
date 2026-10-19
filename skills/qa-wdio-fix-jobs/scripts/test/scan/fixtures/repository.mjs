import { createHash } from 'node:crypto'
import { execFileSync } from 'node:child_process'
import { mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join, relative } from 'node:path'
import { SMALL_BINARY_TIMEOUT_MS } from '../../../../../../test-support/childTimeouts.mjs'

// A throwaway git repository standing in for a web-dossier worktree. Commits
// ignore the user's global hooks, signing and identity, and never start a
// background gc or maintenance that could repack a repository mid-test.
const GIT_CONFIG = ['-c', 'user.name=Fixture', '-c', 'user.email=fixture@example.invalid', '-c', 'commit.gpgsign=false',
  '-c', 'core.hooksPath=/dev/null', '-c', 'gc.auto=0', '-c', 'maintenance.auto=false']
export const git = (root, args) => execFileSync('git', [...GIT_CONFIG, ...args], { cwd: root, encoding: 'utf8', timeout: SMALL_BINARY_TIMEOUT_MS }).trim()

export function writeFiles(root, files) {
  for (const [path, content] of Object.entries(files)) {
    mkdirSync(dirname(join(root, path)), { recursive: true })
    writeFileSync(join(root, path), content)
  }
}

function commit(root, message) {
  git(root, ['add', '--all'])
  git(root, ['commit', '--quiet', '--message', message])
  return git(root, ['rev-parse', 'HEAD'])
}

// The base commit holds baseFiles; the candidate commit on top applies changes.
export function candidateRepository({ baseFiles, changes }) {
  const root = mkdtempSync(join(tmpdir(), 'fix-jobs-scan-'))
  git(root, ['init', '--quiet', '--initial-branch=main'])
  writeFiles(root, baseFiles)
  const base = commit(root, 'base')
  writeFiles(root, changes)
  const candidate = commit(root, 'candidate')
  return { root, base, candidate, cleanup: () => rmSync(root, { recursive: true, force: true }) }
}

const filesUnder = root => readdirSync(root, { recursive: true, withFileTypes: true })
  .filter(entry => entry.isFile()).map(entry => join(entry.parentPath, entry.name)).sort()

// Every file in the repository, .git included, with its content digest.
export const repositoryState = root => Object.fromEntries(filesUnder(root)
  .map(path => [relative(root, path), createHash('sha256').update(readFileSync(path)).digest('hex')]))

// Moves an upstream branch ahead of the candidate's branch point.
export function advancedBase({ root, base }, files) {
  git(root, ['switch', '--quiet', '--create', 'upstream', base])
  writeFiles(root, files)
  const advanced = commit(root, 'upstream moved on')
  git(root, ['switch', '--quiet', 'main'])
  return advanced
}
