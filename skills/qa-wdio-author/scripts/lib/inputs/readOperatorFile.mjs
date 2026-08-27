import { lstat, readFile, stat } from 'node:fs/promises'

export const OPERATOR_FILE_MAX_BYTES = 8 * 1024 * 1024

function fail(reason, extra = {}) {
  return { ok: false, reason, text: null, ...extra }
}

async function followedFileStat(path) {
  const linkStat = await lstat(path)
  if (!linkStat.isSymbolicLink()) {
    return linkStat.isFile() ? { ok: true, fileStat: linkStat } : fail('not_file')
  }
  try {
    const targetStat = await stat(path)
    if (!targetStat.isFile()) return fail('not_file')
    return { ok: true, fileStat: targetStat }
  } catch {
    return fail('not_file')
  }
}

export async function inspectOperatorFile(path, { maxBytes = OPERATOR_FILE_MAX_BYTES } = {}) {
  const target = String(path ?? '').trim()
  if (!target) return fail('missing')
  let inspected
  try {
    inspected = await followedFileStat(target)
  } catch {
    return fail('missing')
  }
  if (!inspected.ok) return inspected
  const size = inspected.fileStat.size
  if (size > maxBytes) return fail('oversize', { size, maxBytes })
  return { ok: true, size, maxBytes, reason: null, text: null }
}

export async function readOperatorFile(path, { maxBytes = OPERATOR_FILE_MAX_BYTES } = {}) {
  const inspected = await inspectOperatorFile(path, { maxBytes })
  if (!inspected.ok) return inspected
  try {
    const text = await readFile(String(path).trim(), 'utf8')
    return { ok: true, text, size: inspected.size, reason: null }
  } catch {
    return fail('unreadable')
  }
}
