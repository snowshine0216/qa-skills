#!/usr/bin/env node
import { readFile } from 'node:fs/promises'
import { join } from 'node:path'
import { resolveMainWorktreeRoot } from '../../../lib/env.mjs'

const option = name => process.argv.includes(name) ? process.argv[process.argv.indexOf(name) + 1] : null
const release = option('--release') ?? '26.08'
const mainRoot = resolveMainWorktreeRoot({ allowFallback: false })
const syncRoot = join(mainRoot, 'output', 'strategy-knowledge', 'confluence-sync')

async function main() {
  const latest = JSON.parse(await readFile(join(syncRoot, 'latest-by-source-release.json'), 'utf8'))
  const runId = latest[`cqt-feature-qa/${release}`]
  if (!runId) throw new Error(`No canonical sync run found for ${release}`)
  const runRoot = join(syncRoot, 'runs', runId)
  const [run, events] = await Promise.all([
    readFile(join(runRoot, 'run.json'), 'utf8').then(JSON.parse),
    readFile(join(runRoot, 'events.jsonl'), 'utf8').then(text => text.trim().split('\n').filter(Boolean).map(JSON.parse)),
  ])
  if (run.status !== 'awaiting-review') throw new Error(`Latest sync stopped at ${run.status}`)
  const forbidden = events.filter(event => /publish|promot|admission|evaluation|apply/i.test(event.type))
  if (forbidden.length) throw new Error('Sync crossed the governed review boundary')
  process.stdout.write(`${JSON.stringify({ valid: true, run_id: runId, status: run.status, forbidden_events: 0 }, null, 2)}\n`)
}

main().catch(error => { console.error(error.message); process.exitCode = 1 })
