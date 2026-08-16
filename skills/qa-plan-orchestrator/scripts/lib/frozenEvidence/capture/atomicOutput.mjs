import { link, mkdir, open, unlink } from 'node:fs/promises'
import { dirname } from 'node:path'

export const writeAtomicNoReplace = async ({ path, bytes }) => {
  await mkdir(dirname(path), { recursive: true })
  const temporaryPath = `${path}.${process.pid}.${Date.now()}.tmp`
  const handle = await open(temporaryPath, 'wx')
  try {
    await handle.writeFile(bytes)
    await handle.sync()
  } finally {
    await handle.close()
  }
  try {
    await link(temporaryPath, path)
  } catch (error) {
    throw error
  } finally {
    await unlink(temporaryPath).catch(() => {})
  }
}
