import { readFileSync, readdirSync } from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { expect, test } from 'vitest'
import { inspectSource } from '../../../../../test-support/functional-size-gate.mjs'
const root = new URL('../../../../../', import.meta.url)
const repoRoot = fileURLToPath(root)
const dailyRoots = ['skills/qa-progress/scripts/lib/daily', 'skills/qa-progress/scripts/test/daily']
function sourceFiles(directory) {
  return readdirSync(directory, { withFileTypes: true }).flatMap(entry => {
    const file = path.join(directory, entry.name)
    return entry.isDirectory() ? sourceFiles(file) : /\.(mjs|js)$/.test(entry.name) ? [file] : []
  })
}
const dailyJavaScript = dailyRoots.flatMap(directory => sourceFiles(path.join(repoRoot, directory)))
test.each(dailyJavaScript)('daily source obeys the 200-line module and 50-line function limits: %s', file => {
  const relativePath = path.relative(repoRoot, file)
  expect(inspectSource(relativePath, readFileSync(file, 'utf8')).violations).toEqual([])
})
