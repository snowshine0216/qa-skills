#!/usr/bin/env node
import { createHash } from 'node:crypto'
import { mkdir, readFile, writeFile } from 'node:fs/promises'
import { join, resolve } from 'node:path'
import { resolveMainWorktreeRoot } from '../../../lib/env.mjs'
import { startServer } from '../server.mjs'

const option = name => process.argv.includes(name) ? process.argv[process.argv.indexOf(name) + 1] : null
const release = option('--release') ?? '26.08'
const repeat = Number(option('--repeat') ?? 2)
const mainRoot = resolveMainWorktreeRoot({ allowFallback: false })
const evidencePath = join(mainRoot, 'output', 'verification', 'knowledge-dashboard-evaluation-workflow', 's2', 'configured-release-sync.json')
const digest = bytes => `sha256:${createHash('sha256').update(bytes).digest('hex')}`
const digestIfPresent = async path => {
  try { return digest(await readFile(path)) } catch (error) { if (error.code === 'ENOENT') return null; throw error }
}
const governedDigests = () => Promise.all([
  'knowledge/_catalog.json',
  'skills/qa-plan-orchestrator/benchmarks/knowledge-corpus/cases/golden-plans.json',
].map(async path => [path, await digestIfPresent(join(mainRoot, path))])).then(Object.fromEntries)

const sleep = milliseconds => new Promise(resolveDelay => setTimeout(resolveDelay, milliseconds))
const waitForRun = async (baseUrl, runId) => {
  for (let attempt = 0; attempt < 1800; attempt += 1) {
    const run = await fetch(`${baseUrl}/api/sync-runs/${runId}`).then(response => response.json())
    if (!['queued', 'running'].includes(run.status)) return run
    await sleep(200)
  }
  throw new Error(`Timed out waiting for sync ${runId}`)
}

const startRun = async (baseUrl, sourceId) => {
  const response = await fetch(`${baseUrl}/api/sync-runs`, {
    method: 'POST', headers: { 'content-type': 'application/json', origin: baseUrl },
    body: JSON.stringify({ source_id: sourceId, release }),
  })
  const body = await response.json()
  if (response.status !== 202) throw new Error(body.error ?? `Sync start failed: ${response.status}`)
  return waitForRun(baseUrl, body.run_id)
}

async function main() {
  if (!Number.isSafeInteger(repeat) || repeat < 2) throw new Error('--repeat must be at least 2')
  const before = await governedDigests()
  const server = await startServer({ port: 0, syncMode: 'cli' })
  const baseUrl = `http://127.0.0.1:${server.address().port}`
  try {
    const releases = await fetch(`${baseUrl}/api/releases`).then(response => response.json())
    const configured = releases.releases.find(item => item.release === release)
    if (!configured) throw new Error(`Release ${release} is not configured`)
    const runs = []
    for (let index = 0; index < repeat; index += 1) runs.push(await startRun(baseUrl, configured.source_id))
    const after = await governedDigests()
    if (new Set(runs.map(run => run.run_id)).size !== runs.length) throw new Error('Repeated sync run IDs are not unique')
    if (new Set(runs.map(run => run.snapshot_id)).size !== 1) throw new Error('Repeated sync snapshots differ')
    const second = runs[1]
    if (second.counts.writes !== 0 || second.counts.downloads !== 0) throw new Error('Second sync was not source-I/O idempotent')
    if (runs.some(run => run.completed !== run.total || run.corpus?.indexed !== run.total)) throw new Error('Configured release inventory is incomplete')
    if (JSON.stringify(before) !== JSON.stringify(after)) throw new Error('Sync changed governed live knowledge or golden bytes')
    const evidence = { schema_version: 1, main_root: mainRoot, release, before, after, runs }
    await mkdir(resolve(evidencePath, '..'), { recursive: true })
    await writeFile(evidencePath, `${JSON.stringify(evidence, null, 2)}\n`)
    process.stdout.write(`${JSON.stringify({ valid: true, evidence: evidencePath, run_ids: runs.map(run => run.run_id), snapshot_id: runs[0].snapshot_id }, null, 2)}\n`)
  } finally { await new Promise(resolveClose => server.close(resolveClose)) }
}

main().catch(error => { console.error(error.message); process.exitCode = 1 })
