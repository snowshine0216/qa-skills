import { readdirSync, readFileSync, statSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'

const TEST_ROOT = join(dirname(fileURLToPath(import.meta.url)), '..')
const SERIES = Object.freeze([
  ['CAL', 4],
  ['EVD', 9],
  ['RCA', 6],
  ['REV', 6],
  ['REF', 12],
  ['INT', 5],
  ['QNT', 16],
])
const SKIP_RE = /(?:it|test|describe)\.skip\s*\(\s*(['"`])([\s\S]*?)\1|x(?:it|test)\s*\(\s*(['"`])([\s\S]*?)\3/g

const pad = (value) => String(value).padStart(2, '0')
const requiredIds = () => SERIES.flatMap(([prefix, max]) => (
  Array.from({ length: max }, (_, index) => `${prefix}-${pad(index + 1)}`)
))

function walk(dir) {
  return readdirSync(dir).flatMap((name) => {
    const path = join(dir, name)
    return statSync(path).isDirectory() ? walk(path) : [path]
  })
}

function skipTitles(text) {
  return [...text.matchAll(SKIP_RE)].map((match) => match[2] ?? match[4] ?? '')
}

describe('acceptance ID registry', () => {
  it('keeps required acceptance IDs present and unskipped in skill tests', () => {
    const files = walk(TEST_ROOT).filter((path) => path.endsWith('.mjs') || path.endsWith('.js'))
    expect(files.length).toBeGreaterThan(0)
    const corpus = files.map((path) => readFileSync(path, 'utf8'))
    const text = corpus.join('\n')
    const missing = requiredIds().filter((id) => !text.includes(id))
    expect(missing).toEqual([])
    const skipped = corpus.flatMap((source, index) => {
      const ids = requiredIds().filter((id) => skipTitles(source).some((title) => title.includes(id)))
      return ids.map((id) => `${files[index]}:${id}`)
    })
    expect(skipped).toEqual([])
  })
})
