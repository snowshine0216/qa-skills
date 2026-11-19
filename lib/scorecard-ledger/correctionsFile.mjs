// I/O boundary for corrections.jsonl: the ONLY store of owner corrections (one JSON object
// per line, append-only). The ledger database never holds them, so deleting or rebuilding
// ledger.sqlite cannot lose an answer.
import { appendFileSync, existsSync, mkdirSync, readFileSync } from 'node:fs'
import { dirname } from 'node:path'
import { validateCorrection } from './corrections.mjs'

const parseLine = (line, index) => {
  try {
    const value = JSON.parse(line)
    return validateCorrection(value).ok ? { value } : { invalid: index + 1 }
  } catch {
    return { invalid: index + 1 }
  }
}

export const readCorrections = (path) => {
  if (!existsSync(path)) return { corrections: [], invalidLines: [] }
  const parsed = readFileSync(path, 'utf8').split('\n').map((line, i) => (line.trim() ? parseLine(line, i) : null)).filter(Boolean)
  return {
    corrections: parsed.filter((p) => p.value).map((p) => p.value),
    invalidLines: parsed.filter((p) => p.invalid).map((p) => p.invalid),
  }
}

const writeLine = (path, correction) => {
  mkdirSync(dirname(path), { recursive: true })
  appendFileSync(path, `${JSON.stringify(correction)}\n`, 'utf8')
}

export const appendCorrection = (path, correction) => {
  const check = validateCorrection(correction)
  if (!check.ok) throw new Error(`INVALID_CORRECTION: ${check.errors.map((e) => `${e.field}:${e.code}`).join(', ')}`)
  if (readCorrections(path).corrections.some((c) => c.id === correction.id)) throw new Error(`DUPLICATE_CORRECTION_ID: ${correction.id}`)
  writeLine(path, correction)
}

export const importCorrections = (path, incoming) => {
  const known = new Set(readCorrections(path).corrections.map((c) => c.id))
  const fresh = incoming.filter((c) => !known.has(c.id))
  fresh.forEach((c) => appendCorrection(path, c))
  return { imported: fresh.length, skipped: incoming.length - fresh.length }
}
