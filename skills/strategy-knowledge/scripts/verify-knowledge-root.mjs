#!/usr/bin/env node

import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { verifyKnowledgeRoot } from './lib/config/knowledgeRootInventory.mjs'

const scriptDir = dirname(fileURLToPath(import.meta.url))
const repoRoot = resolve(scriptDir, '../../..')
const defaultManifest = resolve(scriptDir, '../config/knowledge-root-migration.json')

const optionValue = (args, option) => {
  const index = args.indexOf(option)
  return index === -1 ? undefined : args[index + 1]
}

const args = process.argv.slice(2)
const manifestPath = resolve(optionValue(args, '--manifest') ?? defaultManifest)
const outputPath = optionValue(args, '--evidence') ?? optionValue(args, '--output')
const manifest = JSON.parse(readFileSync(manifestPath, 'utf8'))
const report = {
  generated_at: new Date().toISOString(),
  manifest: relativePath(manifestPath),
  ...verifyKnowledgeRoot(repoRoot, manifest),
}
const rendered = `${JSON.stringify(report, null, 2)}\n`

if (outputPath) {
  const absoluteOutput = resolve(outputPath)
  mkdirSync(dirname(absoluteOutput), { recursive: true })
  writeFileSync(absoluteOutput, rendered)
}

process.stdout.write(rendered)
process.exit(report.valid ? 0 : 1)

function relativePath(path) {
  return path.startsWith(`${repoRoot}/`) ? path.slice(repoRoot.length + 1) : path
}
