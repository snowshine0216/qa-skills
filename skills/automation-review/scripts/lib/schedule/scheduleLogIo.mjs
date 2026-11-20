// schedule-log.jsonl writer (T24; line shape: SPEC-scheduler "Clarified in T21",
// lib/qa-review/scheduleLog.mjs) and the per-profile quiet fire log (SPEC-scheduler F2:
// logs/sessions/<profile>-fires.jsonl, the hourly not-due fires). Only scheduled.sh appends, through
// scripts/scheduled.mjs `log`. Append-only: a line is validated first, then written with ONE O_APPEND
// write of a whole line (atomic per line), mode 0600, creating the directory.
import { chmod, mkdir, open, readFile } from 'node:fs/promises'
import { dirname } from 'node:path'
import { scheduleFiresPath, scheduleLogPath } from '../../../../../lib/qa-review/dataRoot.mjs'
import { validateScheduleLine } from '../../../../../lib/qa-review/scheduleLog.mjs'

const readOrEmpty = async (path) => {
  try {
    return await readFile(path, 'utf8')
  } catch {
    return ''
  }
}

const parseValid = (text) => {
  try {
    const value = JSON.parse(text)
    return validateScheduleLine(value).ok ? [value] : []
  } catch {
    return []
  }
}

const appendLine = async (path, line) => {
  const checked = validateScheduleLine(line)
  if (!checked.ok) return { ok: false, path, errors: [...checked.errors] }
  await mkdir(dirname(path), { recursive: true })
  const text = await readOrEmpty(path)
  const lead = text !== '' && !text.endsWith('\n') ? '\n' : ''
  const handle = await open(path, 'a', 0o600)
  try {
    await handle.write(`${lead}${JSON.stringify(line)}\n`)
  } finally {
    await handle.close()
  }
  await chmod(path, 0o600)
  return { ok: true, path, line }
}

/** @returns {Promise<{ ok: true, path, line } | { ok: false, path, errors }>} */
export const appendScheduleLine = (dataRoot, line) => appendLine(scheduleLogPath(dataRoot), line)

/** The quiet fire log of line.profile (same line shape, validated the same way). */
export const appendFireLine = (dataRoot, line) => appendLine(scheduleFiresPath(dataRoot, line.profile), line)

/** The valid lines of schedule-log.jsonl (an unreadable or invalid line is left out). */
export const readScheduleLines = async (dataRoot) =>
  (await readOrEmpty(scheduleLogPath(dataRoot))).split('\n').filter((l) => l.trim() !== '').flatMap(parseValid)
