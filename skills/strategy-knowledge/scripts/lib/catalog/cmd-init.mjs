#!/usr/bin/env node
// CLI command: init
// Scaffold a new knowledge/ directory with the required subdirectories,
// a .gitignore for raw/, an article template, and run reindex.
// Safe to re-run: skips files/directories that already exist.

import { mkdirSync, writeFileSync, existsSync } from 'node:fs'
import { join, dirname } from 'node:path'
import { fileURLToPath } from 'node:url'
import { spawnSync } from 'node:child_process'

const __dirname = dirname(fileURLToPath(import.meta.url))

function buildTemplateContent() {
  const now = new Date().toISOString()
  return `---
title: "Article Title"
type: domain
tags: [report, authoring]
source: "qa-plan-orchestrator/BCIN-1234"
source_files: []
status: draft
created_at: "${now}"
updated_at: "${now}"
---

# Article Title

Summary paragraph describing what this article covers.

## Key Facts

- Fact one
- Fact two

## Related

- [[related-article]]

## Evidence

- BCIN-1234: source file reference
`
}

const knowledgeDir = process.argv[2]

if (!knowledgeDir || process.argv.includes('--help') || process.argv.includes('-h')) {
  console.log('Usage: cmd-init.mjs <knowledge-dir>')
  process.exit(process.argv.includes('--help') || process.argv.includes('-h') ? 0 : 1)
}

// Scaffold directories
for (const subdir of ['domain', 'operational', 'raw']) {
  const p = join(knowledgeDir, subdir)
  if (!existsSync(p)) {
    mkdirSync(p, { recursive: true })
    console.log(`[init] Created ${subdir}/`)
  }
}

// raw/.gitignore — ignore all raw files (they are local staging, never committed)
const gitignorePath = join(knowledgeDir, 'raw', '.gitignore')
if (!existsSync(gitignorePath)) {
  writeFileSync(gitignorePath, '*\n!.gitignore\n')
  console.log('[init] Created raw/.gitignore')
}

// _template.md
const templatePath = join(knowledgeDir, '_template.md')
if (!existsSync(templatePath)) {
  writeFileSync(templatePath, buildTemplateContent())
  console.log('[init] Created _template.md')
}

// Run reindex to build _catalog.json and _index.md
console.log('[init] Running reindex...')
const runSh = join(__dirname, '..', '..', 'run.sh')
const res = spawnSync('bash', [runSh, 'reindex'], {
  cwd: process.cwd(),
  stdio: 'inherit',
  env: { ...process.env, KNOWLEDGE_DIR: knowledgeDir },
})

process.exit(res.status ?? 0)
