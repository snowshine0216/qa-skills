import { createHash } from 'node:crypto'
import { execFile } from 'node:child_process'
import { lstat, readFile, readlink } from 'node:fs/promises'
import { dirname, isAbsolute, relative, resolve } from 'node:path'
import { promisify } from 'node:util'

const exec = promisify(execFile)
const digest = bytes => createHash('sha256').update(bytes).digest('hex')
const command = (file, args, options = {}) => exec(file, args, { maxBuffer: 16 * 1024 * 1024, ...options })
const output = result => Buffer.isBuffer(result.stdout) ? result.stdout : Buffer.from(result.stdout)
const text = result => output(result).toString('utf8').trim()
const artifactPath = (root, path) => {
  const target = resolve(root, path); const fromRoot = relative(root, target)
  if (fromRoot.startsWith('..') || isAbsolute(fromRoot)) throw new Error('installation artifact escapes evidence root')
  return target
}
const normalizeNames = stdout => stdout.toString('utf8').split(/\r?\n/).map(row => row.replace(/^\.\//, ''))
  .filter(row => row && !row.endsWith('/')).sort()
const parseTreeEntries = result => output(result).toString('utf8').split('\0').filter(Boolean).map(value => {
  const [identity, path] = value.split('\t'); const [mode, , blob] = identity.split(' ')
  return { mode, blob, path }
})

const inspectArchive = async ({ path, untracked, run }) => {
  const listed = output(await run('tar', ['-tf', path])); const names = normalizeNames(listed)
  const expected = (untracked?.entries ?? []).map(row => row.path).sort()
  if (JSON.stringify(names) !== JSON.stringify(expected)) return { valid: false, kind: 'archive', entries: [] }
  const entries = await Promise.all(untracked.entries.map(async row => {
    if (row.type === 'file') {
      const bytes = output(await run('tar', ['-xOf', path, row.path], { encoding: 'buffer' }))
      return { path: row.path, type: 'file', sha256: digest(bytes), symlinkTarget: null }
    }
    const detail = text(await run('tar', ['-tvf', path, row.path])); const target = detail.split(' -> ').at(-1)
    return { path: row.path, type: 'symlink', sha256: digest(Buffer.from(target)), symlinkTarget: target }
  }))
  return { valid: true, kind: 'archive', entries }
}

export const createInstallationReaders = ({ evidenceRoot, run = command,
  readBytes = readFile, stat = lstat, link = readlink }) => ({
  readCandidateState: async ({ declaration }) => {
    const [head, tree] = await Promise.all([
      run('git', ['-C', declaration.rootIdentity, 'rev-parse', 'HEAD^{commit}']),
      run('git', ['-C', declaration.rootIdentity, 'rev-parse', 'HEAD^{tree}']),
    ])
    return { head: text(head), tree: text(tree) }
  },
  readCandidateBytes: async ({ declaration, source, path }) => output(await run('git',
    ['-C', declaration.rootIdentity, 'show', `${source.candidateCommit}:${path}`], { encoding: 'buffer' })),
  readCandidateOwnedEntries: async ({ declaration, source }) => {
    const args = identity => ['-C', declaration.rootIdentity, 'ls-tree', '-rz', identity, '--', ...declaration.ownedPaths]
    const [recorded, current] = await Promise.all([
      run('git', args(source.candidateCommit), { encoding: 'buffer' }), run('git', args('HEAD'), { encoding: 'buffer' }),
    ])
    return { recorded: parseTreeEntries(recorded), current: parseTreeEntries(current) }
  },
  readInstalledEntry: async ({ path }) => {
    const stats = await stat(path); const symlink = stats.isSymbolicLink()
    const rawTarget = symlink ? await link(path) : null
    return { type: symlink ? 'symlink' : 'file', mode: symlink ? '120000' : stats.mode & 0o111 ? '100755' : '100644',
      bytes: await readBytes(path),
      symlinkTarget: rawTarget === null ? null : isAbsolute(rawTarget) ? rawTarget : resolve(dirname(path), rawTarget) }
  },
  inspectBackupArtifact: async ({ artifact, rollback, untracked, declaration }) => {
    const path = artifactPath(evidenceRoot, artifact.path)
    if (artifact.kind === 'archive') return inspectArchive({ path, untracked, run })
    await run('git', ['-C', declaration.rootIdentity, 'bundle', 'verify', path])
    const heads = text(await run('git', ['bundle', 'list-heads', path]))
    return { valid: true, kind: 'bundle', headIncluded: heads.includes(rollback.head), entries: [] }
  },
})
