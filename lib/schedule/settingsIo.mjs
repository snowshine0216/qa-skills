// schedule-settings.jsonl I/O (SPEC-scheduler "Owner change 2026-11-19"): the one writer module both
// skills use. Append-only: a line is validated, then written with ONE O_APPEND write of a whole line
// (atomic per line), mode 0600, creating the registry directory. A missing file is no lines; an
// invalid line in the file is an error of the read (the caller decides what to do with it).
import { chmod, mkdir, open, readFile } from 'node:fs/promises'
import { dirname } from 'node:path'
import { scheduleSettingsPath } from '../qa-review/dataRoot.mjs'
import { validateSettingsLine } from './settings.mjs'

export const SETTINGS_FILE = 'schedule-settings.jsonl'

const parseLine = (text, n) => {
  try {
    const value = JSON.parse(text)
    const checked = validateSettingsLine(value)
    return checked.ok ? { value } : { errors: checked.errors.map((e) => `${SETTINGS_FILE}:L${n}: ${e}`) }
  } catch (error) {
    return { errors: [`${SETTINGS_FILE}:L${n}: not JSON (${error.message})`] }
  }
}

/** Pure: the lines of a file text, or every line error. */
export const parseSettingsLines = (text) => {
  const parsed = text.split('\n').map((t, i) => ({ t, n: i + 1 })).filter((l) => l.t.trim() !== '').map((l) => parseLine(l.t, l.n))
  const errors = parsed.flatMap((p) => p.errors ?? [])
  return errors.length > 0 ? { ok: false, errors } : { ok: true, lines: parsed.map((p) => p.value) }
}

const readText = async (path) => {
  try {
    return await readFile(path, 'utf8')
  } catch (error) {
    if (error.code === 'ENOENT') return null
    throw error
  }
}

/** @returns {Promise<{ ok: true, exists, path, lines } | { ok: false, path, errors }>} */
export const readSettingsLines = async (dataRoot) => {
  const path = scheduleSettingsPath(dataRoot)
  const text = await readText(path)
  if (text === null) return { ok: true, exists: false, path, lines: [] }
  const parsed = parseSettingsLines(text)
  return parsed.ok ? { ok: true, exists: true, path, lines: parsed.lines } : { ok: false, path, errors: parsed.errors }
}

const appendText = async (path, text) => {
  await mkdir(dirname(path), { recursive: true })
  const handle = await open(path, 'a', 0o600)
  try {
    await handle.write(text)
  } finally {
    await handle.close()
  }
  await chmod(path, 0o600)
}

/** Validate, then append one line. @returns {Promise<{ ok: true, path, line } | { ok: false, path, errors }>} */
export const appendSettingsLine = async (dataRoot, line) => {
  const path = scheduleSettingsPath(dataRoot)
  const checked = validateSettingsLine(line)
  if (!checked.ok) return { ok: false, path, errors: [...checked.errors] }
  const text = await readText(path)
  const lead = text && !text.endsWith('\n') ? '\n' : ''
  await appendText(path, `${lead}${JSON.stringify(line)}\n`)
  return { ok: true, path, line }
}
