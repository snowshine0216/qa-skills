import { createHash } from 'node:crypto'
import { copyFile, mkdir, readdir, readFile } from 'node:fs/promises'
import { dirname, isAbsolute, posix, relative, resolve, sep } from 'node:path'

export const sha256 = bytes => createHash('sha256').update(bytes).digest('hex')
const logical = value => value.split(sep).join('/')
const canonical = entries => JSON.stringify({
  schema: 'cdt-stage7-frozen-source/v1',
  entries: entries.map(({ path, role, byteLength, sha256: hash }) => ({
    path, role, byteLength, sha256: hash,
  })),
})

function safeRelative(path) {
  return typeof path === 'string' && path !== '' && !isAbsolute(path)
    && posix.normalize(path) === path && !path.split('/').includes('..')
}

async function filesBelow(root, current = root) {
  const rows = await readdir(current, { withFileTypes: true })
  const nested = await Promise.all(rows.map(async row => {
    const path = resolve(current, row.name)
    if (row.isSymbolicLink()) throw new Error(`Frozen package contains symlink: ${path}`)
    if (row.isDirectory()) return filesBelow(root, path)
    if (!row.isFile()) throw new Error(`Frozen package contains unsupported entry: ${path}`)
    return [logical(relative(root, path))]
  }))
  return nested.flat().sort()
}

export function candidateRevision(entries) {
  return sha256(canonical(entries))
}

export async function measureFrozenPackage({ packageRoot, roles = new Map() }) {
  const paths = await filesBelow(packageRoot)
  const entries = await Promise.all(paths.map(async path => {
    const bytes = await readFile(resolve(packageRoot, path))
    return { path, role: roles.get(path) ?? 'backend', byteLength: bytes.length, sha256: sha256(bytes) }
  }))
  return { entries, candidateRevision: candidateRevision(entries) }
}

export async function materializeStage7SourcePackage({ repoRoot, packageRoot, entries }) {
  if (!isAbsolute(repoRoot) || !isAbsolute(packageRoot)) throw new Error('Source roots must be absolute')
  for (const entry of entries) {
    if (!safeRelative(entry.path)) throw new Error(`Unsafe source package path: ${entry.path}`)
    const source = resolve(repoRoot, entry.path)
    const destination = resolve(packageRoot, entry.path)
    await mkdir(dirname(destination), { recursive: true })
    await copyFile(source, destination)
  }
  return measureFrozenPackage({
    packageRoot,
    roles: new Map(entries.map(row => [row.path, row.role])),
  })
}
