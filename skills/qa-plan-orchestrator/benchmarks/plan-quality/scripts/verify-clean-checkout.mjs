import { createHash } from 'node:crypto'
import { execFile as execFileCallback } from 'node:child_process'
import { access, mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { promisify } from 'node:util'
import { campaignRuntimeOutputPath } from '../lib/campaign/cleanCheckoutVerification.mjs'

const execFile = promisify(execFileCallback)
const here = dirname(fileURLToPath(import.meta.url))
const repositoryRoot = resolve(here, '../../../../../')
const option = name => {
  const index = process.argv.indexOf(name)
  return index >= 0 && index + 1 < process.argv.length ? process.argv[index + 1] : undefined
}
const campaign = option('--campaign')
const requestedCommit = option('--commit')
const receiptPath = option('--receipt')
const fail = message => { throw new Error(`CLEAN_CHECKOUT_VERIFY: ${message}`) }
const sha = bytes => createHash('sha256').update(bytes).digest('hex')
const exists = path => access(path).then(() => true, () => false)

const persistNoReplace = async (path, value) => {
  const bytes = Buffer.from(`${JSON.stringify(value, null, 2)}\n`)
  const existing = await readFile(path).catch(error => error?.code === 'ENOENT' ? null : Promise.reject(error))
  if (existing && !Buffer.from(existing).equals(bytes)) fail('external verification receipt changed')
  if (existing) return
  await mkdir(dirname(path), { recursive: true })
  await writeFile(path, bytes, { flag: 'wx' })
}

const main = async () => {
  if (!campaign || !requestedCommit) fail('--campaign and --commit are required')
  const commit = (await execFile('git', ['-C', repositoryRoot, 'rev-parse', '--verify', `${requestedCommit}^{commit}`])).stdout.trim()
  const checkout = await mkdtemp(join(tmpdir(), 'qpo-clean-checkout-'))
  let added = false
  try {
    await execFile('git', ['-C', repositoryRoot, 'worktree', 'add', '--detach', checkout, commit]); added = true
    const runtimeOutput = campaignRuntimeOutputPath({ checkout, campaign })
    if (await exists(runtimeOutput)) fail('clean checkout unexpectedly contains campaign runtime output')
    const before = (await execFile('git', ['-C', checkout, 'status', '--porcelain'])).stdout
    if (before) fail('candidate checkout is not clean')
    const script = join(checkout, 'skills/qa-plan-orchestrator/benchmarks/plan-quality/scripts/verify-frozen-corpus.mjs')
    const verified = await execFile(process.execPath, [script, '--campaign', campaign], { cwd: checkout, maxBuffer: 50 * 1024 * 1024 })
    if (!verified.stdout.includes('FROZEN_CORPUS_VALID')) fail('frozen corpus verifier did not reach terminal success')
    const after = (await execFile('git', ['-C', checkout, 'status', '--porcelain'])).stdout
    if (after || await exists(runtimeOutput)) fail('verification mutated the candidate checkout')
    const lockPath = join(checkout, 'skills/qa-plan-orchestrator/benchmarks/plan-quality/campaigns', campaign, 'inputs.lock.json')
    const lockBytes = await readFile(lockPath); const lock = JSON.parse(lockBytes)
    const tree = (await execFile('git', ['-C', checkout, 'rev-parse', '--verify', 'HEAD^{tree}'])).stdout.trim()
    const receipt = { schema_version: 1, issuer: 'qpo-clean-checkout-verifier', campaign, commit, tree, lock_digest: sha(lockBytes), corpus_tree_digest: lock.corpus_tree_digest, status: 'valid', live_calls: 0, output_present: false, verified_at: new Date().toISOString(), no_replace: true }
    if (receiptPath) await persistNoReplace(receiptPath, receipt)
    process.stdout.write(`${JSON.stringify(receipt)}\nCLEAN_CHECKOUT_INPUTS_VALID\n`)
  } finally {
    if (added) await execFile('git', ['-C', repositoryRoot, 'worktree', 'remove', '--force', checkout]).catch(() => {})
    if (await exists(checkout)) await rm(checkout, { recursive: true, force: true })
  }
}

main().catch(error => { process.stderr.write(`${error.message}\n`); process.exitCode = 1 })
