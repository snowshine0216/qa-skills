import { readFileSync, readdirSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { join, relative } from 'node:path'
import { expect, test } from 'vitest'
import { inspectSource } from '../../../../../test-support/functional-size-gate.mjs'
const root = fileURLToPath(new URL('../../../../../', import.meta.url))
const files = ['skills/qa-progress/scripts/lib/history', 'skills/qa-progress/scripts/test/history']
  .flatMap(directory => readdirSync(join(root, directory)).filter(name => name.endsWith('.mjs')).map(name => join(root, directory, name)))
test.each(files)('history obeys module/function size limits: %s', path => {
  expect(inspectSource(relative(root, path), readFileSync(path, 'utf8')).violations).toEqual([])
})
