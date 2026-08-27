import { constants } from 'node:fs'
import { link, lstat, mkdir, open, unlink } from 'node:fs/promises'
import { randomUUID } from 'node:crypto'
import { dirname, isAbsolute, join, parse, relative, sep } from 'node:path'
import { canonicalLeanJson } from '../../../../../lib/canonical-json.mjs'
import { parseJsonNamed } from '../../../../../lib/json-io.mjs'

function ioError(code, message, cause) {
  const error = new Error(`${code}: ${message}`, { cause })
  error.code = code
  return error
}

function absoluteComponents(path) {
  if (!isAbsolute(path)) throw new Error(`absolute path required: ${path}`)
  const root = parse(path).root
  const suffix = relative(root, path).split(sep).filter(Boolean)
  return suffix.reduce((paths, part) => [...paths, join(paths.at(-1), part)], [root])
}

export async function assertNoSymlinkComponents(path, invalidCode) {
  for (const component of absoluteComponents(path)) {
    let info
    try {
      info = await lstat(component)
    } catch (error) {
      if (error.code === 'ENOENT') break
      throw ioError(invalidCode, `cannot inspect canonical path component ${component}`, error)
    }
    if (info.isSymbolicLink()) {
      throw ioError(invalidCode, `canonical path contains symbolic link ${component}`)
    }
  }
}

async function rejectSymlinkTarget(path, invalidCode) {
  try {
    const info = await lstat(path)
    if (info.isSymbolicLink()) {
      throw ioError(invalidCode, `canonical record is a symbolic link: ${path}`)
    }
    return true
  } catch (error) {
    if (error.code === 'ENOENT') return false
    throw error
  }
}

export async function readCanonicalRecord({ path, missingCode, invalidCode }) {
  await assertNoSymlinkComponents(path, invalidCode)
  let handle
  try {
    handle = await open(path, constants.O_RDONLY | constants.O_NOFOLLOW)
  } catch (error) {
    if (error.code === 'ENOENT') throw ioError(missingCode, `missing record at ${path}`, error)
    if (error.code === 'ELOOP') throw ioError(invalidCode, `record is a symbolic link: ${path}`, error)
    throw error
  }
  try {
    await assertNoSymlinkComponents(dirname(path), invalidCode)
    const bytes = await handle.readFile('utf8')
    let parsed
    try {
      parsed = parseJsonNamed(bytes, path)
    } catch (error) {
      throw ioError(invalidCode, `malformed record at ${path}`, error)
    }
    if (bytes !== canonicalLeanJson(parsed)) {
      throw ioError(invalidCode, `record bytes are not canonical at ${path}`)
    }
    return { bytes, parsed }
  } finally {
    await handle.close()
  }
}

export async function writeCanonicalRecordExclusive({ path, value, invalidCode }) {
  const parent = dirname(path)
  await assertNoSymlinkComponents(parent, invalidCode)
  await mkdir(parent, { recursive: true })
  await assertNoSymlinkComponents(parent, invalidCode)
  if (await rejectSymlinkTarget(path, invalidCode)) {
    const error = ioError('EEXIST', `canonical record already exists: ${path}`)
    error.code = 'EEXIST'
    throw error
  }

  const tempPath = `${path}.${process.pid}.${randomUUID()}.tmp`
  let tempExists = false
  try {
    await assertNoSymlinkComponents(parent, invalidCode)
    const handle = await open(
      tempPath,
      constants.O_WRONLY | constants.O_CREAT | constants.O_EXCL | constants.O_NOFOLLOW,
      0o600,
    )
    tempExists = true
    try {
      await assertNoSymlinkComponents(parent, invalidCode)
      await handle.writeFile(canonicalLeanJson(value), 'utf8')
      await handle.sync()
    } finally {
      await handle.close()
    }
    await assertNoSymlinkComponents(parent, invalidCode)
    await rejectSymlinkTarget(path, invalidCode)
    try {
      await link(tempPath, path)
    } catch (error) {
      if (error.code === 'EEXIST') {
        await rejectSymlinkTarget(path, invalidCode)
        throw ioError('EEXIST', `canonical record already exists: ${path}`, error)
      }
      throw error
    }
  } finally {
    if (tempExists) {
      try {
        await assertNoSymlinkComponents(parent, invalidCode)
        await unlink(tempPath)
      } catch { /* best-effort cleanup after a failed or successful publish */ }
    }
  }
}
