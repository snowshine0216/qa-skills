#!/usr/bin/env node
// Real read-only dry run of readGitHub: prints the run notes, the receipt and the runtime as JSON.
// Writes nothing. Usage: node githubDryRun.mjs [--keys <tsv whose first column is a Jira key>] [--full]
//   --full also prints every PR fact record.
import { existsSync, readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { createGhRunner } from './ghRunner.mjs'
import { readGitHub } from './index.mjs'

const KEY = /^[A-Z][A-Z0-9]+-\d+$/
const GH_FALLBACK_DIR = '/opt/homebrew/bin'

export const keysFromTsv = (text) =>
  [...new Set(text.split(/\r?\n/).map((line) => line.split('\t')[0].trim()).filter((key) => KEY.test(key)))]

const argValue = (argv, flag) => (argv.includes(flag) ? argv[argv.indexOf(flag) + 1] : null)

const main = async (argv) => {
  const keysPath = argValue(argv, '--keys')
  const defectKeys = keysPath && existsSync(keysPath) ? keysFromTsv(readFileSync(keysPath, 'utf8')) : []
  const env = { ...process.env, PATH: `${process.env.PATH ?? ''}:${GH_FALLBACK_DIR}` }
  const started = Date.now()
  const out = await readGitHub({ defectKeys, run: createGhRunner({ env }) })
  const report = {
    runtimeMs: Date.now() - started, defectKeysGiven: defectKeys.length, prs: out.prs.length,
    notes: out.notes, receipt: out.receipts[0], defectEvidence: out.defectEvidence,
    ...(argv.includes('--full') ? { prFacts: out.prs } : {}),
  }
  process.stdout.write(`${JSON.stringify(report, null, 2)}\n`)
  return out.receipts[0].status === 'error' ? 1 : 0
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  main(process.argv.slice(2)).then((code) => { process.exitCode = code })
}
