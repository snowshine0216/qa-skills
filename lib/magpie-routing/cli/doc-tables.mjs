#!/usr/bin/env node
// Prints the generated tables for docs/reference/magpie-routing.md, or with
// --write rewrites their marked blocks in place.

import { readFileSync, writeFileSync } from 'node:fs'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

import { DOC_TABLES, replaceGeneratedBlock } from '../doc-tables.mjs'

const DOC_PATH = join(resolve(dirname(fileURLToPath(import.meta.url)), '..', '..', '..'), 'docs', 'reference', 'magpie-routing.md')

if (process.argv[2] === '--write') {
  const updated = Object.entries(DOC_TABLES).reduce(
    (text, [name, render]) => replaceGeneratedBlock(text, name, render()),
    readFileSync(DOC_PATH, 'utf8'),
  )
  writeFileSync(DOC_PATH, updated)
  process.stdout.write(`Updated ${DOC_PATH}\n`)
} else {
  Object.entries(DOC_TABLES).forEach(([name, render]) => process.stdout.write(`## ${name}\n\n${render()}\n`))
}
