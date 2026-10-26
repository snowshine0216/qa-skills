import { execFileSync } from 'node:child_process'
import { mkdirSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { SMALL_BINARY_TIMEOUT_MS } from '../../../../../../test-support/childTimeouts.mjs'
import { treeContents } from './installer.mjs'

// Bootstrap independently of the subject: no inherited Git or user configuration.
const setupEnvironment = (root) => ({ PATH: process.env.PATH, HOME: root,
  GIT_CONFIG_NOSYSTEM: '1', GIT_CONFIG_GLOBAL: '/dev/null',
  GIT_AUTHOR_NAME: 'Foreign Fixture', GIT_AUTHOR_EMAIL: 'foreign@example.invalid',
  GIT_COMMITTER_NAME: 'Foreign Fixture', GIT_COMMITTER_EMAIL: 'foreign@example.invalid' })

export const foreignGit = (root, ...args) => execFileSync('git', ['-C', root,
  '-c', 'core.hooksPath=/dev/null', '-c', 'commit.gpgsign=false', ...args], {
  encoding: 'utf8', timeout: SMALL_BINARY_TIMEOUT_MS, env: setupEnvironment(root),
}).trim()

export function foreignRepository(root) {
  mkdirSync(root, { recursive: true })
  foreignGit(root, 'init', '-q')
  writeFileSync(join(root, 'tracked.txt'), 'foreign committed content\n')
  foreignGit(root, 'add', '.')
  foreignGit(root, 'commit', '-qm', 'Foreign fixture baseline')
  writeFileSync(join(root, 'staged.txt'), 'unrelated staged work\n')
  foreignGit(root, 'add', 'staged.txt')
  writeFileSync(join(root, 'unrelated-user-work.txt'), 'unrelated uncommitted work\n')
  return { head: foreignGit(root, 'rev-parse', 'HEAD'), snapshot: treeContents(root),
    routing: { GIT_DIR: join(root, '.git'), GIT_WORK_TREE: root } }
}
