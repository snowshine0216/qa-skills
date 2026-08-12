#!/usr/bin/env node
import { createHash } from 'node:crypto'
import { lstatSync, readFileSync, readdirSync, readlinkSync, realpathSync } from 'node:fs'
import { basename, join, relative, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { planQualityDashboardKey, createPlanQualityTrialSource } from '../../../lib/run-trace/planQualityTrialSource.mjs'
import { startServer } from '../server.mjs'

const REQUIRED = Object.freeze(['main-root', 'campaign', 'case', 'lane', 'trial', 'attempt'])

export function parseArgs(argv) {
  const values = {}
  for (let index = 0; index < argv.length; index += 2) {
    const flag = argv[index]
    const value = argv[index + 1]
    if (!flag?.startsWith('--') || value === undefined) throw new Error(`invalid argument near ${flag ?? '(end)'}`)
    values[flag.slice(2)] = value
  }
  const missing = REQUIRED.filter(key => !values[key])
  if (missing.length) throw new Error(`missing required options: ${missing.map(key => `--${key}`).join(', ')}`)
  const trial = Number(values.trial)
  const attempt = Number(values.attempt)
  if (![trial, attempt].every(value => Number.isInteger(value) && value > 0)) throw new Error('trial and attempt must be positive integers')
  return { mainRoot: resolve(values['main-root']), identity: {
    campaign: values.campaign, case_id: values.case, lane: values.lane, trial, attempt,
  } }
}

const filesBelow = root => {
  const walk = path => readdirSync(path, { withFileTypes: true }).flatMap(entry => {
    const child = join(path, entry.name)
    return entry.isDirectory() && !entry.isSymbolicLink() ? walk(child) : [child]
  })
  return walk(root).sort()
}

const treeDigest = root => createHash('sha256').update(JSON.stringify(filesBelow(root).map(path => {
  const info = lstatSync(path)
  return {
    path: relative(root, path), type: info.isSymbolicLink() ? 'symlink' : 'file',
    bytes: info.size, modified_ms: info.mtimeMs,
    digest: createHash('sha256').update(info.isSymbolicLink() ? readlinkSync(path) : readFileSync(path)).digest('hex'),
  }
}))).digest('hex')

const getJson = async (baseUrl, path) => {
  const response = await fetch(`${baseUrl}${path}`)
  if (!response.ok) throw new Error(`${path} returned HTTP ${response.status}: ${await response.text()}`)
  return response.json()
}

const assertTrialHistory = detail => {
  const phase5a = detail.phases.find(phase => phase.stage === 'phase5a')
  const phase5b = detail.phases.find(phase => phase.stage === 'phase5b')
  if (!phase5a || !phase5b) throw new Error('detail is missing Phase 5a or Phase 5b history')
  const errors = phase5a.errors?.recorded?.length ?? 0
  if (errors < 1) throw new Error('Phase 5a has no recorded error history')
  return { phase5a: phase5a.disposition, phase5a_errors: errors, phase5b: phase5b.disposition }
}

const verifyArtifact = async (baseUrl, identity, dashboardKey, artifacts) => {
  const artifact = artifacts.find(row => row.open_path && /validator_feedback/i.test(row.path))
    ?? artifacts.find(row => row.open_path)
  if (!artifact) throw new Error('detail has no openable artifact inside the trial')
  const query = new URLSearchParams({
    skill: 'qa-plan-orchestrator', feature: identity.case_id, run: dashboardKey, path: artifact.open_path,
  })
  const response = await fetch(`${baseUrl}/api/artifact?${query}`)
  if (!response.ok) throw new Error(`artifact returned HTTP ${response.status}: ${await response.text()}`)
  return artifact.rel_path ?? basename(artifact.path)
}

export async function verifyPlanQualityTrial({ mainRoot, identity }) {
  const dashboardKey = planQualityDashboardKey(identity)
  const source = createPlanQualityTrialSource().resolve({ mainRoot }, {
    skill: 'qa-plan-orchestrator', feature: identity.case_id, runId: dashboardKey,
  })
  if (!source) throw new Error(`validated trial source not found: ${dashboardKey}`)
  const before = treeDigest(source.runDir)
  const server = startServer({ mainRoot, port: 0 })
  await new Promise((resolveListening, reject) => {
    server.once('listening', resolveListening)
    server.once('error', reject)
  })
  try {
    const baseUrl = `http://127.0.0.1:${server.address().port}`
    const index = await getJson(baseUrl, '/api/index')
    const matches = index.l0.features.flatMap(feature => feature.runs).filter(run => run.run_id === dashboardKey)
    if (matches.length !== 1) throw new Error(`expected one dashboard row, found ${matches.length}`)
    const detailPayload = await getJson(baseUrl, `/api/run/qa-plan-orchestrator/${identity.case_id}/${dashboardKey}`)
    const history = assertTrialHistory(detailPayload.detail)
    const artifact = await verifyArtifact(baseUrl, identity, dashboardKey, detailPayload.detail.artifacts)
    const after = treeDigest(source.runDir)
    if (after !== before) throw new Error('dashboard reads modified the trial QPO directory')
    return { dashboard_key: dashboardKey, source_kind: source.sourceKind, read_only: source.readOnly,
      run_dir: realpathSync(source.runDir), qpo_tree_digest: after, artifact, history }
  } finally {
    await new Promise(resolveClose => server.close(resolveClose))
  }
}

export async function main(argv = process.argv.slice(2), io = console) {
  try {
    const result = await verifyPlanQualityTrial(parseArgs(argv))
    io.log('PLAN_QUALITY_TRIAL_VALID')
    io.log(JSON.stringify(result, null, 2))
    return 0
  } catch (error) {
    io.error(`PLAN_QUALITY_TRIAL_INVALID: ${error.message}`)
    return 1
  }
}

if (fileURLToPath(import.meta.url) === resolve(process.argv[1] ?? '')) process.exitCode = await main()
