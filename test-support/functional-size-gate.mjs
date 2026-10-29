#!/usr/bin/env node
import { readFile, readdir } from 'node:fs/promises'
import { statSync } from 'node:fs'
import { relative, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { measureModule } from './module-measure/measure.mjs'

export function inspectSource(path, source) {
  const measured = measureModule(source, path)
  const violations = [
    ...(measured.lines > 200 ? [{ kind: 'module', path, lines: measured.lines, limit: 200 }] : []),
    ...measured.functions.filter(({ lines }) => lines > 50).map(({ name, lines }) => ({ kind: 'function', path, name, lines, limit: 50 })),
  ]
  return { path, lines: measured.lines, violations }
}

async function filesUnder(path) {
  if (!statSync(path).isDirectory()) return path.endsWith('.mjs') ? [path] : []
  const entries = await readdir(path, { withFileTypes: true })
  const nested = await Promise.all(entries.filter(({ name }) => name !== 'test' && name !== 'fixtures').map(({ name }) => filesUnder(resolve(path, name))))
  return nested.flat().filter(file => file.endsWith('.mjs') && !file.endsWith('.test.mjs'))
}

export async function inspectPaths(repoRoot, inputs) {
  const files = (await Promise.all(inputs.map(input => filesUnder(resolve(repoRoot, input))))).flat()
  const records = await Promise.all(files.map(async file => inspectSource(relative(repoRoot, file), await readFile(file, 'utf8'))))
  return { valid: records.every(({ violations }) => violations.length === 0), files: records.length, violations: records.flatMap(({ violations }) => violations) }
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const repoRoot = process.cwd()
  const result = await inspectPaths(repoRoot, process.argv.slice(2))
  console.log(JSON.stringify(result, null, 2))
  if (!result.valid) process.exitCode = 1
}
