// skills/qa-browser-test/scripts/lib/defect-detection/productDefectStore.mjs
// The single I/O edge for product defects: append-validated / read-all JSONL.
import { appendFile, readFile, writeFile, mkdir } from 'node:fs/promises'
import { dirname } from 'node:path'
import { validateProductDefect } from './productDefect.mjs'

export async function appendDefect(filePath, record) {
  const validated = validateProductDefect(record) // throws before any write
  await mkdir(dirname(filePath), { recursive: true })
  await appendFile(filePath, `${JSON.stringify(validated)}\n`, 'utf8')
  return validated
}

/**
 * I/O: replace the store with `records`, validating EVERY one before anything is written.
 *
 * The derived-artifact writer, as against `appendDefect`'s incremental one. Stage 8's C3
 * candidate triage re-derives the whole store from the unit results on disk, so a resumed
 * or re-entered stage must not double it — an append there would grow the file on every
 * pass, and an "already exists, skip" guard would freeze a stale store the first time a
 * unit was retried. Validate-all-then-write also means a bad record cannot leave a
 * half-written file behind.
 *
 * Nothing else writes this path today (`appendDefect` has no production caller), so
 * replacing is not clobbering another producer's rows; the day one appears, it will need
 * its own merge and this comment is where to start.
 */
export async function writeDefects(filePath, records) {
  const validated = records.map((r) => validateProductDefect(r)) // throws before any write
  await mkdir(dirname(filePath), { recursive: true })
  await writeFile(filePath, validated.map((r) => `${JSON.stringify(r)}\n`).join(''), 'utf8')
  return validated
}

export async function readDefects(filePath) {
  let raw
  try {
    raw = await readFile(filePath, 'utf8')
  } catch (err) {
    if (err.code === 'ENOENT') return []
    throw err
  }
  // Nit #4: skip a malformed line with file+line context rather than aborting the whole
  // read. A single corrupt JSONL line (partial write, manual edit) must not lose every
  // valid defect already persisted.
  return raw
    .split('\n')
    .map((line, i) => ({ line, lineNo: i + 1 }))
    .filter(({ line }) => line.trim())
    .flatMap(({ line, lineNo }) => {
      try {
        return [JSON.parse(line)]
      } catch (err) {
        console.warn(`[productDefectStore] readDefects: skipping malformed line ${lineNo} of ${filePath}: ${err.message}`)
        return []
      }
    })
}
