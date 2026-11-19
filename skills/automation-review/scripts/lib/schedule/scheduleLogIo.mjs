// schedule-log.jsonl writer (T24; line shape: SPEC-scheduler "Clarified in T21",
// lib/qa-review/scheduleLog.mjs). Only scheduled.sh appends, through scripts/scheduled.mjs `log`.
// Append-only: a line is validated first, then written with ONE O_APPEND write of a whole line
// (atomic per line), mode 0600, creating the registry directory.
import { chmod, mkdir, open, readFile } from 'node:fs/promises'
import { dirname } from 'node:path'
import { scheduleLogPath } from '../../../../../lib/qa-review/dataRoot.mjs'
import { validateScheduleLine } from '../../../../../lib/qa-review/scheduleLog.mjs'

const endsWithoutNewline = async (path) => {
  try {
    const text = await readFile(path, 'utf8')
    return text !== '' && !text.endsWith('\n')
  } catch {
    return false
  }
}

/** @returns {Promise<{ ok: true, path, line } | { ok: false, path, errors }>} */
export const appendScheduleLine = async (dataRoot, line) => {
  const path = scheduleLogPath(dataRoot)
  const checked = validateScheduleLine(line)
  if (!checked.ok) return { ok: false, path, errors: [...checked.errors] }
  await mkdir(dirname(path), { recursive: true })
  const lead = (await endsWithoutNewline(path)) ? '\n' : ''
  const handle = await open(path, 'a', 0o600)
  try {
    await handle.write(`${lead}${JSON.stringify(line)}\n`)
  } finally {
    await handle.close()
  }
  await chmod(path, 0o600)
  return { ok: true, path, line }
}
