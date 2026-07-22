// skills/qa-browser-test/scripts/lib/defect-detection/productDefectStore.mjs
// The single I/O edge for product defects: append-validated / read-all JSONL.
import { appendFile, readFile, mkdir } from 'node:fs/promises'
import { dirname } from 'node:path'
import { validateProductDefect } from './productDefect.mjs'

export async function appendDefect(filePath, record) {
  const validated = validateProductDefect(record) // throws before any write
  await mkdir(dirname(filePath), { recursive: true })
  await appendFile(filePath, `${JSON.stringify(validated)}\n`, 'utf8')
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
