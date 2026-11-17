// I/O boundary for jira-writes.jsonl: one line per ai-missed label write attempt
// ({ at, key, label, ok, code }), append-only. The review queue reads it for retry cards.
import { appendFileSync, existsSync, mkdirSync, readFileSync } from 'node:fs'
import { dirname } from 'node:path'

const isRecord = (v) => v !== null && typeof v === 'object' && typeof v.key === 'string' && typeof v.ok === 'boolean'

const parseLine = (line) => {
  try {
    const value = JSON.parse(line)
    return isRecord(value) ? value : null
  } catch {
    return null
  }
}

export const readJiraWrites = (path) => {
  if (!existsSync(path)) return []
  return readFileSync(path, 'utf8').split('\n').filter((line) => line.trim()).map(parseLine).filter(Boolean)
}

export const appendJiraWrite = (path, record) => {
  mkdirSync(dirname(path), { recursive: true })
  appendFileSync(path, `${JSON.stringify(record)}\n`, 'utf8')
}
