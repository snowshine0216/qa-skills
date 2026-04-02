#!/usr/bin/env node
import { fileURLToPath } from 'node:url'
import { resolve } from 'node:path'
import { runFromManifest as libRun, buildSpawnTask, parseCliArgs, runCli } from '../../../lib/spawn-from-manifest.mjs'

export { buildSpawnTask, parseCliArgs }

export async function stubContentFor(filePath, _taskText) {
  const base = filePath.split('/').pop()
  if (base === 'fix_plan_raw.json') {
    return JSON.stringify({
      errorType: 'xpath_text_mismatch',
      strategy: 'update_label',
      targetFile: 'regression/test.spec.js',
      locatorSnippet: "await $('//div').waitForDisplayed()",
      oldValue: 'Old Value',
      newValue: '<VERIFY_IN_BROWSER>',
      rationale: 'Test stub — browser will confirm actual value',
      confidence: 0.8,
    }) + '\n'
  }
  if (base === 'wdio_raw.txt') {
    return 'PASS\n'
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
