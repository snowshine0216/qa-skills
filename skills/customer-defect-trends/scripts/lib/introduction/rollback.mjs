import { cp, lstat, mkdtemp, rm } from 'node:fs/promises'
import { join } from 'node:path'
import { tmpdir } from 'node:os'

const present = async (path) => lstat(path).then(() => true).catch((error) => {
  if (error.code === 'ENOENT') return false
  throw error
})

async function capture(path, dir, index) {
  const exists = await present(path)
  const backup = join(dir, String(index))
  if (exists) await cp(path, backup, { recursive: true })
  return { path, backup, exists }
}

async function restore(entry) {
  await rm(entry.path, { recursive: true, force: true })
  if (entry.exists) await cp(entry.backup, entry.path, { recursive: true })
}

export async function withRollback(paths, work) {
  const dir = await mkdtemp(join(tmpdir(), 'cdt-introduction-rollback-'))
  const entries = await Promise.all(paths.map((path, index) => capture(path, dir, index)))
  try {
    return await work()
  } catch (error) {
    await Promise.all(entries.map(restore))
    throw error
  } finally {
    await rm(dir, { recursive: true, force: true })
  }
}
