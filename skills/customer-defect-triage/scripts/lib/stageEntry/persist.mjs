import { chmod, mkdir, open } from 'node:fs/promises'
import { dirname } from 'node:path'

export const writeExclusiveFile = async (path, bytes, mode = 0o400) => {
  await mkdir(dirname(path), { recursive: true })
  const handle = await open(path, 'wx', mode)
  try {
    await handle.writeFile(bytes)
    await handle.sync()
  } finally {
    await handle.close()
  }
  await chmod(path, mode)
}

export const syncDirectory = async (directory) => {
  const handle = await open(directory, 'r')
  try { await handle.sync() } finally { await handle.close() }
}
