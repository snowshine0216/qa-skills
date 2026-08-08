import { mkdir, open, rename } from 'node:fs/promises'
import { dirname } from 'node:path'

export async function writeDurableAtomic(path, content, { hooks = {}, label = 'write' } = {}) {
  const directory = dirname(path)
  await mkdir(directory, { recursive: true })
  const temporary = `${path}.${process.pid}.${Date.now()}.tmp`
  const handle = await open(temporary, 'wx', 0o600)
  try {
    await handle.writeFile(content, 'utf8')
    await handle.sync()
    await hooks.afterFileSync?.({ label, path, temporary })
  } finally { await handle.close() }
  await rename(temporary, path)
  const parent = await open(directory, 'r')
  try {
    await parent.sync()
    await hooks.afterDirectorySync?.({ label, path })
  } finally { await parent.close() }
  return path
}
