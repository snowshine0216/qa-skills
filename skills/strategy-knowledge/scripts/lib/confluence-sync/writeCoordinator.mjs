import { mkdir, rename, rm, writeFile } from 'node:fs/promises'
import { dirname } from 'node:path'

const sortedValue = value => {
  if (Array.isArray(value)) return value.map(sortedValue)
  if (!value || typeof value !== 'object') return value
  return Object.fromEntries(Object.keys(value).sort().map(key => [key, sortedValue(value[key])]))
}

export const stableJson = value => `${JSON.stringify(sortedValue(value), null, 2)}\n`

export async function atomicWriteJson(targetPath, value, dependencies = {}) {
  const writeImpl = dependencies.writeFileImpl ?? writeFile
  const renameImpl = dependencies.renameImpl ?? rename
  const rmImpl = dependencies.rmImpl ?? rm
  const tempPath = `${targetPath}.${process.pid}.tmp`
  await mkdir(dirname(targetPath), { recursive: true })
  try {
    await writeImpl(tempPath, stableJson(value), 'utf8')
    await renameImpl(tempPath, targetPath)
  } catch (error) {
    await rmImpl(tempPath, { force: true }).catch(() => {})
    throw error
  }
}
