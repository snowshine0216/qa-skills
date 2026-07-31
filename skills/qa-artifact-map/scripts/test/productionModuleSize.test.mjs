import { readdirSync, readFileSync } from 'node:fs'
import { join, relative, resolve } from 'node:path'
import { describe, expect, it } from 'vitest'

const SKILL_ROOT = resolve(import.meta.dirname, '../..')
const LIMIT = 200

function modules(dir) {
  return readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const path = join(dir, entry.name)
    if (entry.isDirectory()) return modules(path)
    return entry.isFile() && entry.name.endsWith('.mjs') ? [path] : []
  })
}

describe('module size', () => {
  it('keeps every module at or below 200 lines', () => {
    const oversized = modules(SKILL_ROOT).flatMap((path) => {
      const lines = readFileSync(path, 'utf8').split('\n').length
      return lines > LIMIT ? [`${relative(SKILL_ROOT, path)}: ${lines}`] : []
    })
    expect(oversized).toEqual([])
  })
})
