#!/usr/bin/env node
import { createHash } from 'node:crypto'
import { mkdir, readFile, writeFile } from 'node:fs/promises'
import { dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { buildVerificationReport, verifyReport } from './lib/report/verificationReport.mjs'

const sha256 = value => createHash('sha256').update(value).digest('hex')
const readJson = async path => JSON.parse(await readFile(path, 'utf8'))
const option = (args, name, fallback) => args.includes(name) ? args[args.indexOf(name) + 1] : fallback

const evidencePaths = root => ({
  syncFirst: resolve(root, 's8/sync-first.json'),
  syncSecond: resolve(root, 's8/sync-second.json'),
  evaluation: resolve(root, 's8/eval/result.json'),
  documentation: resolve(root, 's8/documentation-sync.json'),
  rollback: resolve(root, 's8/rollback.json'),
  dashboard: resolve(root, 's8/index-parity.json'),
  accessibility: resolve(root, 's8/a11y.json'),
})

const accessibilitySummary = record => ({
  ...record,
  serious: record.views?.flatMap(view => view.violations).filter(item => item.impact === 'serious').length ?? 0,
  critical: record.views?.flatMap(view => view.violations).filter(item => item.impact === 'critical').length ?? 0,
})

async function loadInput(repoRoot, release, evidenceRoot) {
  const paths = evidencePaths(evidenceRoot)
  const entries = await Promise.all(Object.entries(paths).map(async ([key, path]) => [key, await readJson(path), path]))
  const records = Object.fromEntries(entries.map(([key, value]) => [key, value]))
  const inventory = await readJson(resolve(repoRoot, `knowledge/inventory/releases/${release}.json`))
  const stageDecisions = await Promise.all(Array.from({ length: 9 }, async (_, stage) => {
    const path = `stage-${stage}.md`
    const text = await readFile(resolve(repoRoot, `docs/superpowers/plans/evidence/confluence-knowledge-corpus/${path}`), 'utf8')
    return { stage, path, decision: /## (?:Eyeball conclusion|Exit decision)/.test(text) ? 'PASS' : 'FAIL' }
  }))
  const evidenceDigests = await Promise.all(entries.map(async ([, , path]) => ({ path: path.replace(`${repoRoot}/`, ''), sha256: sha256(await readFile(path)) })))
  return {
    release, ...records, inventory, stageDecisions, evidenceDigests,
    dashboard: { ...records.dashboard, counts: { artifacts: records.dashboard.counts.index_artifacts } },
    accessibility: accessibilitySummary(records.accessibility),
  }
}

async function main() {
  const args = process.argv.slice(2)
  if (args.includes('--help')) {
    console.log('Usage: writeVerificationReport.mjs [--release YY.MM] --evidence-root <dir> --output <md> | --check <md> --evidence-root <dir>')
    return
  }
  const repoRoot = resolve(dirname(fileURLToPath(import.meta.url)), '../../..')
  const release = option(args, '--release', '26.08')
  const evidenceRoot = resolve(repoRoot, option(args, '--evidence-root', 'output/verification/confluence-corpus'))
  const input = await loadInput(repoRoot, release, evidenceRoot)
  const report = buildVerificationReport(input)
  const target = resolve(repoRoot, option(args, '--check', option(args, '--output', 'docs/2026-08-03-confluence-knowledge-corpus/verification-report.md')))
  if (args.includes('--check')) {
    const stored = await readFile(target, 'utf8')
    const verified = verifyReport(stored)
    if (stored !== report || !verified.valid) throw new Error(`verification report is stale: ${JSON.stringify(verified)}`)
    console.log(JSON.stringify({ valid: true, output: target, sha256: sha256(stored) }, null, 2))
    return
  }
  await mkdir(dirname(target), { recursive: true })
  await writeFile(target, report)
  const verified = verifyReport(report)
  console.log(JSON.stringify({ ...verified, output: target, sha256: sha256(report) }, null, 2))
  if (!verified.valid) process.exitCode = 3
}

if (process.argv[1] === fileURLToPath(import.meta.url)) await main()
