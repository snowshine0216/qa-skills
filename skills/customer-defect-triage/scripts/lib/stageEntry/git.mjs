import { execFileSync } from 'node:child_process'
import { createGitEvidence } from '../git-evidence.mjs'

const runGit = (root, args) => execFileSync('git', args, {
  cwd: root, encoding: 'utf8', timeout: 10_000,
}).trim()

export const createStageEntryGit = (repositoryRoot) => ({
  ...createGitEvidence(repositoryRoot),
  commitMessage: async (commit) => runGit(repositoryRoot, ['log', '-1', '--format=%B', commit]),
  objectExists: async (commit) => {
    try {
      runGit(repositoryRoot, ['cat-file', '-e', `${commit}^{commit}`])
      return true
    } catch {
      return false
    }
  },
  commitParents: async (commit) => {
    const [oid, ...parents] = runGit(repositoryRoot, ['rev-list', '--parents', '-n', '1', commit]).split(' ')
    return oid ? parents : []
  },
  firstParentHistory: async (head) => {
    const text = runGit(repositoryRoot, ['rev-list', '--first-parent', head])
    return text ? text.split('\n') : []
  },
})
