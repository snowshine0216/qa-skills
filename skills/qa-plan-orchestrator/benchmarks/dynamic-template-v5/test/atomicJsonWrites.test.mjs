import { readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'

const libDir = join(dirname(fileURLToPath(import.meta.url)), '../lib')

function sourceOf(name) {
  return readFileSync(join(libDir, name), 'utf8')
}

describe('live wrap JSON writes are atomic', () => {
  it.each(['runContext.mjs', 'armExecution.mjs'])(
    '%s uses writeJsonAtomic and does not write task.json/run.json via writeFile(',
    (name) => {
      const source = sourceOf(name)
      expect(source).toContain('writeJsonAtomic')
      expect(source).not.toMatch(/writeFile\([^)]*(?:task|run)\.json/)
      expect(source).not.toMatch(/writeFile\(path,\s*(?:json\(value\)|`\$\{JSON\.stringify)/)
    },
  )
})
