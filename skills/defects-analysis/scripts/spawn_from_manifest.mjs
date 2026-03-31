#!/usr/bin/env node
import { readFile } from 'node:fs/promises'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { runFromManifest as libRun, buildSpawnTask, parseCliArgs, runCli } from '../../../lib/spawn-from-manifest.mjs'

export { buildSpawnTask, parseCliArgs }

export async function stubContentFor(filePath, _taskText) {
  const base = filePath.split('/').pop()
  if (base.includes('_REPORT_DRAFT') || base.includes('_REPORT_FINAL')) {
    const isRelease = base.startsWith('release_')
    if (isRelease) {
      const runDir = dirname(filePath)
      try {
        const inputs = JSON.parse(await readFile(join(runDir, 'context', 'release_summary_inputs.json'), 'utf8'))
        const featureLines = (inputs.features ?? []).map(f =>
          `- ${f.feature_key}: ${f.release_packet_dir}`
        ).join('\n')
        return `# Release Defect Analysis Report\n\n## 1. Report Header\n\nTest stub.\n\n## Features\n\n${featureLines}\n`
      } catch {
        return '# Release Defect Analysis Report\n\n## 1. Report Header\n\nTest stub.\n'
      }
    }
    return '# QA Risk & Defect Analysis Report\n\n## 1. Report Header\n\nTest stub.\n'
  }
  if (base === 'report_review_delta.md') {
    return '## Verdict\n\n- accept\n'
  }
  if (base === 'report_review_notes.md') {
    return '## Report Review Notes\n\n### C1\n**Verdict**: pass\n'
  }
  if (filePath.endsWith('.json')) {
    return '{}\n'
  }
  return '# Stub\n'
}

export async function runFromManifest(manifestPath, opts = {}) {
  return libRun(manifestPath, opts, { stubContentFor })
}

const currentPath = fileURLToPath(import.meta.url)
const executedPath = process.argv[1] ? resolve(process.argv[1]) : ''
if (currentPath === executedPath) {
  runCli(process.argv.slice(2), stubContentFor).catch(err => { console.error(err.message); process.exit(1) })
}
