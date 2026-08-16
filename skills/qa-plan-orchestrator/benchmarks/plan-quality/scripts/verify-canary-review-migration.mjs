#!/usr/bin/env node
import { createHash } from 'node:crypto'
import { readFile, readdir, realpath } from 'node:fs/promises'
import { join, relative } from 'node:path'
import { fileURLToPath } from 'node:url'
import { campaignPaths } from '../lib/campaign/campaignPaths.mjs'
import { isContained, loadVerifierContext, parseVerifierArgs, resolveCampaignRoot, sameIdentity } from './lib/verifierCli.mjs'

const sourceRoleSets = Object.freeze({
  pre_backedge: ['phase5a_draft', 'phase5a_delta', 'phase5b_draft', 'phase5b_audit', 'phase5b_delta'],
  post_backedge: ['phase5a_draft', 'phase5a_delta', 'phase5b_input_draft', 'phase5b_audit', 'phase5b_delta', 'phase5b_review_output', 'phase5b_dispatch_receipt'],
})
const sha = bytes => createHash('sha256').update(bytes).digest('hex')
const fail = message => { throw new Error(`CANARY_REVIEW_MIGRATION: ${message}`) }
const safeRelative = path => typeof path === 'string' && path.length > 0 && !path.startsWith('/') && !path.split('/').some(part => !part || part === '.' || part === '..')
const readJson = async path => JSON.parse(await readFile(path, 'utf8'))
const traceRows = async path => (await readFile(path, 'utf8')).trim().split('\n').filter(Boolean).map((line, index) => { try { return JSON.parse(line) } catch { fail(`trace line ${index + 1} is invalid JSON`) } })
const phase = value => Number(String(value ?? '').match(/phase_?(\d+)/)?.[1] ?? NaN)
const transitionRows = ({ task, receipt, trace }) => [task?.review_transition, receipt?.target_transition, ...trace.flatMap(row => [row.target_transition, row.transition, row.review_transition])].filter(Boolean)

const receiptShape = receipt => {
  const actual = new Set((receipt?.sources ?? []).map(row => row?.role))
  return Object.entries(sourceRoleSets).find(([, expected]) => actual.size === expected.length && expected.every(role => actual.has(role)))?.[0] ?? null
}

const verifyTracePrefix = ({ receipt, traceBytes, shape }) => {
  if (shape !== 'post_backedge') return
  const prefix = receipt?.trace_prefix
  if (prefix?.relative_path !== 'trace.jsonl' || !Number.isInteger(prefix?.byte_length) ||
    prefix.byte_length < 1 || prefix.byte_length > traceBytes.length || !/^[a-f0-9]{64}$/.test(prefix?.sha256 ?? '')) {
    fail('post-backedge migration trace prefix binding is invalid')
  }
  if (sha(traceBytes.subarray(0, prefix.byte_length)) !== prefix.sha256) {
    fail('post-backedge migration trace prefix digest drift')
  }
}

const verifySources = async ({ receipt, qpo, shape }) => {
  const rows = receipt?.sources
  const roles = sourceRoleSets[shape] ?? []
  if (!Array.isArray(rows) || rows.length !== roles.length || new Set(rows.map(row => row?.role)).size !== rows.length || !roles.every(role => rows.some(row => row?.role === role))) fail('migration receipt must declare each exact source role once')
  await Promise.all(rows.map(async row => {
    if (!safeRelative(row.relative_path) || !Number.isInteger(row.round) || row.round < 1 || !/^[a-f0-9]{64}$/.test(row.sha256 ?? '')) fail(`invalid source receipt row for ${row?.role}`)
    if ((row.role.startsWith('phase5a') && row.round !== 5) || (row.role.startsWith('phase5b') && row.round !== receipt.phase5b_round)) fail(`source round mismatch for ${row.role}`)
    const path = join(qpo, row.relative_path); const resolved = await realpath(path); if (!isContained(qpo, resolved)) fail(`source escapes qpo root: ${row.role}`)
    if (sha(await readFile(resolved)) !== row.sha256) fail(`source digest drift: ${row.role}`)
  }))
}
const allFiles = async root => (await Promise.all((await readdir(root, { withFileTypes: true })).map(async entry => {
  const path = join(root, entry.name); if (entry.isSymbolicLink()) fail(`symlink is forbidden: ${path}`)
  return entry.isDirectory() ? allFiles(path) : entry.isFile() ? [path] : fail(`non-file artifact: ${path}`)
}))).flat()
const terminal = task => task?.overall_status === 'completed' || task?.terminal?.status === 'completed'
const completedPhase5bRefactor = row => row?.kind === 'llm' && row?.stage === 'phase5b' && row?.agent_name === 'qa-refactor' && row?.lifecycle === 'completed' && typeof row?.agent_id === 'string' && row.agent_id.length > 0 && typeof row?.output_path === 'string' && /phase5b.*refactor/i.test(row.output_path)
const phase5aRoundSixArtifact = path => !path.startsWith('logs/') && /phase5a.*(?:[-_]r6|round[-_]6)(?:[._-]|$)/i.test(path)
const phase5aRoundSixAgentCall = row => row?.kind === 'llm' && row?.stage === 'phase5a' && Number(row?.attempt) === 6

export async function verifyCanaryReviewMigration({ identity, root, config, preTerminal = false }) {
  if (!config.canaries.some(canary => sameIdentity({ campaign: config.id, ...canary }, identity))) fail('identity is not a configured canary')
  const expected = await resolveCampaignRoot({ root, campaign: config.id })
  const qpo = await realpath(join(campaignPaths(expected, identity).trial, 'qpo')).catch(() => fail('attempt qpo directory is missing'))
  if (!isContained(expected, qpo)) fail('qpo directory escapes campaign root')
  const tracePath = join(qpo, 'trace.jsonl')
  const [task, trace, traceBytes, receiptBytes] = await Promise.all([
    readJson(join(qpo, 'task.json')), traceRows(tracePath), readFile(tracePath),
    readFile(join(qpo, 'context', 'legacy_review_backedge_migration_v1.json')),
  ])
  const receipt = JSON.parse(receiptBytes); const metadata = task?.legacy_review_backedge_migration; const shape = receiptShape(receipt)
  const preservedPhase5bRound = shape === 'post_backedge' ? receipt?.phase5b_round - 1 : receipt?.phase5b_round
  const postBackedgeAttemptsValid = shape !== 'post_backedge' || receipt?.preserved_counters?.phase5b_attempts === receipt?.phase5b_round
  if (receipt?.schema_version !== 1 || receipt?.migration_id !== 'legacy-phase5b-backedge-v1' || receipt?.feature_id !== identity.case_id || typeof receipt?.run_key !== 'string' || receipt.run_key.length === 0 || receipt?.phase5a_round !== 5 || !Number.isInteger(receipt?.phase5b_round) || receipt.phase5b_round < 1 || !shape || receipt?.preserved_counters?.phase5a_round !== 5 || receipt?.preserved_counters?.phase5a_attempts !== task?.phase5a_attempts || receipt?.preserved_counters?.phase5b_round !== preservedPhase5bRound || !postBackedgeAttemptsValid) fail('migration receipt identity, counters, or rounds are invalid')
  if (task?.phase5a_round !== 5 || metadata?.schema_version !== 1 || !['normalized', 'boundary_revalidated'].includes(metadata?.status) || metadata?.receipt_path !== 'context/legacy_review_backedge_migration_v1.json' || metadata?.receipt_sha256 !== sha(receiptBytes)) fail('task migration receipt binding is invalid')
  if (JSON.stringify(receipt.target_transition) !== JSON.stringify({ action: 'revalidate_current', currentPhase: 'phase5a', nextPhase: 'phase5a', reasonCode: 'legacy_review_backedge_migrated' })) fail('migration transition is invalid')
  await verifySources({ receipt, qpo, shape })
  verifyTracePrefix({ receipt, traceBytes, shape })
  if ((await allFiles(qpo)).some(path => phase5aRoundSixArtifact(relative(qpo, path))) || trace.some(phase5aRoundSixAgentCall)) fail('Phase5a round 6 reviewer artifact or agent call exists')
  const migrationEvents = trace.filter(row => row?.name === 'legacy_review_backedge_migrated' || row?.event === 'legacy_review_backedge_migrated')
  if (migrationEvents.length !== 1) fail('trace must contain exactly one legacy migration event')
  if (transitionRows({ task, receipt, trace }).some(row => !Number.isFinite(phase(row.currentPhase)) || !Number.isFinite(phase(row.nextPhase)) || phase(row.nextPhase) < phase(row.currentPhase))) fail('backward or malformed review transition found')
  const phase6 = trace.findIndex(row => phase(row?.stage) === 6 || phase(row?.name) === 6); const refactor = trace.findIndex(completedPhase5bRefactor)
  if (!preTerminal && (!terminal(task) || phase6 < 0)) fail('terminal completion evidence is required (use --pre-terminal before Phase6)')
  if (phase6 >= 0 && (refactor < 0 || refactor > phase6)) fail('Phase5b self-refactor must precede Phase6')
  return Object.freeze({ ok: true, qpo })
}

async function main(argv) {
  const parsed = parseVerifierArgs(argv, { booleanFlags: ['pre-terminal'] }); const { root, config } = await loadVerifierContext(parsed)
  await verifyCanaryReviewMigration({ identity: parsed, root, config, preTerminal: parsed['pre-terminal'] }); process.stdout.write('CANARY_REVIEW_MIGRATION_VALID\n')
}
if (process.argv[1] === fileURLToPath(import.meta.url)) main(process.argv.slice(2)).catch(error => { console.error(error.message); process.exit(1) })
