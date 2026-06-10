// skills/qa-browser-test/scripts/lib/productDefectStore.mjs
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
  return raw.split('\n').filter((line) => line.trim()).map((line) => JSON.parse(line))
}
