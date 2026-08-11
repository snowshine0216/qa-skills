import { execFile as callback } from 'node:child_process'
import { lstat, realpath } from 'node:fs/promises'
import { isAbsolute, relative, resolve } from 'node:path'
import { promisify } from 'node:util'

const execFile = promisify(callback)
const COMMIT = /^[0-9a-f]{40}$/
const TREE_ROW = /^([0-9]{6}) (\S+) ([0-9a-f]{40,64})\t(.+)$/
const fail = message => { throw new Error(`CAMPAIGN_CAPTURE: pinned Git tree ${message}`) }

const validateRoot = async repositoryRoot => {
  if (typeof repositoryRoot !== 'string' || !isAbsolute(repositoryRoot)) fail('requires an absolute repository root')
  const info = await lstat(repositoryRoot)
  if (!info.isDirectory() || info.isSymbolicLink() || await realpath(repositoryRoot) !== resolve(repositoryRoot)) fail('repository root must be a canonical non-symlink directory')
}

const parseRows = ({ stdout, requestedPath }) => stdout.toString('utf8').split('\0').filter(Boolean).map(value => {
  const match = value.match(TREE_ROW)
  if (!match) fail('returned a malformed tree row')
  const [, mode, type, object, path] = match
  if (!['100644', '100755'].includes(mode) || type !== 'blob') fail(`contains a symlink or non-regular blob: ${path}`)
  if (path !== requestedPath && !path.startsWith(`${requestedPath}/`)) fail('returned a path outside the requested tree')
  if (path.includes('\\') || path.split('/').some(part => !part || part === '.' || part === '..')) fail('returned an unsafe path')
  return Object.freeze({ mode, object, path })
})

const mapBounded = async ({ rows, limit = 8, mapper }) => {
  const output = Array(rows.length); let next = 0
  const worker = async () => {
    while (next < rows.length) { const index = next; next += 1; output[index] = await mapper(rows[index]) }
  }
  await Promise.all(Array.from({ length: Math.min(limit, rows.length) }, worker))
  return output
}

export const readPinnedGitTree = async ({ repositoryRoot, commit, path }) => {
  await validateRoot(repositoryRoot)
  if (!COMMIT.test(commit ?? '') || typeof path !== 'string' || !path || isAbsolute(path) || relative('.', path).startsWith('..')) fail('requires a pinned commit and safe relative tree path')
  let stdout
  try { ({ stdout } = await execFile('git', ['-C', repositoryRoot, 'ls-tree', '-r', '-z', '--full-tree', commit, '--', path], { encoding: 'buffer', maxBuffer: 16 * 1024 * 1024 })) }
  catch { fail('could not enumerate the pinned tree') }
  const rows = parseRows({ stdout, requestedPath: path })
  if (rows.length === 0) fail('pinned tree is empty')
  const entries = await mapBounded({ rows, mapper: async row => {
    try {
      const result = await execFile('git', ['-C', repositoryRoot, 'cat-file', 'blob', row.object], { encoding: 'buffer', maxBuffer: 32 * 1024 * 1024 })
      return Object.freeze({ path: row.path, mode: row.mode, bytes: Buffer.from(result.stdout) })
    } catch { fail(`could not read pinned blob ${row.path}`) }
  } })
  return Object.freeze(entries)
}
