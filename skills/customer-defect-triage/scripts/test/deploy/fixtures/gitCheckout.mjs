import { execFileSync } from 'node:child_process'
import { mkdirSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { SMALL_BINARY_TIMEOUT_MS } from '../../../../../../test-support/childTimeouts.mjs'
import { gitEnvironment } from '../../../lib/deploy/gitEnvironment.mjs'

export const git = (root, ...args) => execFileSync('git', ['-C', root,
  '-c', 'core.hooksPath=/dev/null', '-c', 'commit.gpgsign=false', ...args], {
  encoding: 'utf8', timeout: SMALL_BINARY_TIMEOUT_MS,
  env: { ...gitEnvironment(process.env), GIT_CONFIG_NOSYSTEM: '1', GIT_CONFIG_GLOBAL: '/dev/null',
    GIT_AUTHOR_NAME: 'Deployment Fixture', GIT_AUTHOR_EMAIL: 'fixture@example.invalid',
    GIT_COMMITTER_NAME: 'Deployment Fixture', GIT_COMMITTER_EMAIL: 'fixture@example.invalid' },
}).trim()

export function initializeGit(root, { commit = true } = {}) {
  mkdirSync(root, { recursive: true })
  git(root, 'init', '-q')
  if (!commit) return null
  writeFileSync(join(root, 'fixture-revision.txt'), 'isolated deployment fixture\n')
  git(root, 'add', '.')
  git(root, '-c', 'user.name=Deployment Fixture', '-c', 'user.email=fixture@example.invalid',
    '-c', 'commit.gpgsign=false', 'commit', '-qm', 'Deployment fixture revision')
  return git(root, 'rev-parse', 'HEAD')
}
