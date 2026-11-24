// I/O boundary for <data dir>/delivery-samples.jsonl (SPEC-feature-delivery §5.3, T7): append-only, one
// JSON line per "Check a sample" draw ({ at, release, seed, features, attributions }). The draw is pure
// (delivery/sampleDraw.mjs); loadLedger turns the lines into delivery-sample rows (delivery/sampleRows.mjs).
import { appendFileSync, existsSync, mkdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'

export const SAMPLES_FILE = 'delivery-samples.jsonl'

const parseLine = (line) => {
  try {
    return [JSON.parse(line)]
  } catch {
    return []
  }
}

export const appendSample = (dataDir, line) => {
  mkdirSync(dataDir, { recursive: true })
  appendFileSync(join(dataDir, SAMPLES_FILE), `${JSON.stringify(line)}\n`, 'utf8')
}

// A missing file (or no data dir) is no lines; a line that is not JSON is skipped.
export const readSampleLines = (dataDir) => {
  const path = dataDir ? join(dataDir, SAMPLES_FILE) : null
  if (!path || !existsSync(path)) return []
  return readFileSync(path, 'utf8').split('\n').filter((line) => line.trim() !== '').flatMap(parseLine)
}
