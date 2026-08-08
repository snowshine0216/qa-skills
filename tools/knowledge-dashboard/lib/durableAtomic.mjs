import { mkdir, open, rename, unlink } from 'node:fs/promises'
import { dirname } from 'node:path'
import { randomUUID } from 'node:crypto'

const syncDirectory = async path => {
  const handle = await open(path, 'r')
  try { await handle.sync() } finally { await handle.close() }
}

export async function writeDurableAtomic(path, content, hooks = {}) {
  const directory = dirname(path)
  await mkdir(directory, { recursive: true })
  const temporary = `${path}.${process.pid}.${randomUUID()}.tmp`
  try {
    const handle = await open(temporary, 'wx', 0o600)
    try {
      await handle.writeFile(content)
      await handle.sync()
      await hooks.afterFileSync?.({ path: temporary })
    } finally { await handle.close() }
    await rename(temporary, path)
    await syncDirectory(directory)
    await hooks.afterDirectorySync?.({ path: directory })
  } finally {
    await unlink(temporary).catch(error => { if (error.code !== 'ENOENT') throw error })
  }
  return path
}

export const writeDurableJson = (path, value) => writeDurableAtomic(path, `${JSON.stringify(value)}\n`)
