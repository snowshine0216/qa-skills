import { execFile } from 'node:child_process'
import { promisify } from 'node:util'
const execute = promisify(execFile)

export const gitTree = async (commit, overrides = {}) => {
  if (typeof overrides.gitTree === 'function') return overrides.gitTree(commit)
  const { stdout } = await execute('git', ['rev-parse', `${commit}^{tree}`], { cwd: process.cwd(), encoding: 'utf8' })
  const tree = stdout.trim()
  if (!/^[a-f0-9]{40}$/.test(tree)) throw new Error('REAL_E2_INVALID_TREE')
  return tree
}

export const currentCommit = async (overrides = {}) => {
  if (typeof overrides.currentCommit === 'function') return overrides.currentCommit()
  const { stdout } = await execute('git', ['rev-parse', 'HEAD'], { cwd: process.cwd(), encoding: 'utf8' })
  return stdout.trim()
}

export const gitJson = async (commit, path, overrides = {}) => {
  if (typeof overrides.gitJson === 'function') return overrides.gitJson(commit, path)
  const { stdout } = await execute('git', ['show', `${commit}:${path}`], { cwd: process.cwd(), encoding: 'utf8' })
  try { return JSON.parse(stdout) } catch { throw new Error('REAL_E2_INVALID_GIT_JSON') }
}

const gitValue = async (commit, path, overrides, format) => {
  if (typeof overrides[format] === 'function') return overrides[format](commit, path)
  const { stdout } = await execute('/usr/bin/git', ['show', `${commit}:${path}`], { cwd: process.cwd(), encoding: 'utf8' })
  return stdout
}
export const gitText = (commit, path, overrides = {}) => gitValue(commit, path, overrides, 'gitText')
export const gitBlob = async (commit, path, overrides = {}) => {
  if (typeof overrides.gitBlob === 'function') return overrides.gitBlob(commit, path)
  const { stdout } = await execute('/usr/bin/git', ['rev-parse', `${commit}:${path}`], { cwd: process.cwd(), encoding: 'utf8' })
  return stdout.trim()
}
