// uploads.jsonl beside the packages: one JSON line per Jira upload, so the same content is not sent twice.
import { appendFile, mkdir, readFile } from 'node:fs/promises'
import { join } from 'node:path'

export const LEDGER_FILE = 'uploads.jsonl'

/** Pure: the newest entry for this event and content digest, or null. */
export const findUpload = (entries, { event, digest }) =>
  entries.findLast((entry) => entry.event === event && entry.digest === digest) ?? null

// A torn or hand-edited line is skipped, never fatal: at worst one upload repeats.
const parseLine = (line) => {
  try {
    return [JSON.parse(line)]
  } catch {
    return []
  }
}

export async function readLedger(dir) {
  try {
    const text = await readFile(join(dir, LEDGER_FILE), 'utf8')
    return text.split('\n').filter((line) => line.trim() !== '').flatMap(parseLine)
  } catch (error) {
    if (error.code === 'ENOENT') return []
    throw error
  }
}

export async function appendLedger(dir, entry) {
  await mkdir(dir, { recursive: true })
  await appendFile(join(dir, LEDGER_FILE), `${JSON.stringify(entry)}\n`)
}
