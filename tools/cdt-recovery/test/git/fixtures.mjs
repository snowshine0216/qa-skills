import { execFile } from 'node:child_process'
import { mkdtemp, mkdir, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { promisify } from 'node:util'

const execFileAsync = promisify(execFile)

export const runGit = async (args, options = {}) => execFileAsync('git', args, {
  encoding: options.encoding ?? 'utf8',
  input: options.input,
  maxBuffer: 1024 * 1024,
})

const gitAt = (root, ...args) => runGit(['-C', root, ...args])

export const writeRepoFile = async (root, path, contents) => {
  const absolute = join(root, path)
  await mkdir(join(absolute, '..'), { recursive: true })
  await writeFile(absolute, contents)
}

export const createRepository = async () => {
  const fixtureRoot = await mkdtemp(join(tmpdir(), 'cdt-recovery-git-'))
  const root = join(fixtureRoot, 'repo')
  await mkdir(root)
  await gitAt(root, 'init', '--object-format=sha1', '--initial-branch=main')
  await gitAt(root, 'config', 'user.email', 'fixture@example.com')
  await gitAt(root, 'config', 'user.name', 'Fixture User')
  await writeRepoFile(root, 'owned.txt', 'base\n')
  await gitAt(root, 'add', '--', 'owned.txt')
  await gitAt(root, 'commit', '-m', 'baseline')
  return {
    fixtureRoot,
    root,
    cleanup: () => rm(fixtureRoot, { recursive: true, force: true }),
    git: (...args) => gitAt(root, ...args),
  }
}

export const findPath = (records, path) => records.find(record => record.path === path)
