import { createHash } from 'node:crypto'
import { access, mkdir, readFile, realpath, writeFile } from 'node:fs/promises'
import { join, resolve } from 'node:path'
import { verifyRun } from '../../../dynamic-template-v5/lib/verification.mjs'
import { createExactEvaluator, REDUCED_GENERATOR_EXACT_CHECK_NAMES } from './exactChecks.mjs'
import { buildReducedExactEvidence } from './reducedExactEvidence.mjs'

const TEMPLATE_SHA = '7900a598e3ad481ff778be8ead61808513fa5a460f6db3741b28cf2ab1f8e3a2'
const LIVE_TREE = 'qa-plan-orchestrator-dynamic-template-v5'
const REQUIRED_SOURCES = Object.freeze(['plan', 'input_lock', 'run', 'task', 'source_snapshot', 'run_report', 'trace'])
const SHA = /^[0-9a-f]{64}$/
const fail = message => { throw new Error(`EXACT_ATTEMPT: ${message}`) }
const hashBytes = bytes => createHash('sha256').update(bytes).digest('hex')
const hashFile = async path => hashBytes(await readFile(path))
const same = (left, right) => ['campaign', 'case_id', 'lane', 'trial', 'attempt'].every(key => left?.[key] === right?.[key])
const attemptRoot = (root, identity, kind) => join(root, kind, identity.case_id, identity.lane, `trial-${identity.trial}`, `attempt-${identity.attempt}`)
const readJson = path => readFile(path, 'utf8').then(JSON.parse)

export const isReducedGenerator = config => config?.modelPolicy?.generator === 'dynamic-template-v5'
export const evaluationBindingFile = config => (isReducedGenerator(config) ? 'generator-binding.json' : 'qpo-binding.json')

export const assertEvaluableAttempt = (attempt, config) => {
  const reduced = isReducedGenerator(config)
  if (attempt?.stage !== (reduced ? 'generator_completed' : 'qpo_completed') || !SHA.test(attempt.binding_digest ?? '')) {
    throw new Error(`CAMPAIGN_CLI: evaluation requires the same attempt ${reduced ? 'generator completed' : 'QPO completed'} binding`)
  }
}

const readJsonFile = async path => {
  const bytes = await readFile(path).catch(error => {
    if (error?.code === 'ENOENT') fail(`missing ${path}`)
    throw error
  })
  try { return { bytes, json: JSON.parse(bytes.toString('utf8')) } } catch { fail(`invalid JSON: ${path}`) }
}

const openBinding = async ({ outputRoot, identity }) => {
  const path = join(attemptRoot(outputRoot, identity, 'trials'), 'generator-binding.json')
  const { bytes, json } = await readJsonFile(path)
  if (!same(json?.identity, identity)) fail('generator binding identity mismatch')
  return { path, digest: hashBytes(bytes), binding: json }
}

const assertSources = async ({ binding, outputRoot, identity }) => {
  const generatorPlan = join(attemptRoot(outputRoot, identity, 'trials'), 'generator', 'qa_plan_final.md')
  const campaignLock = join(outputRoot, 'inputs.lock.json')
  const sources = binding.sources ?? {}
  for (const name of REQUIRED_SOURCES) {
    const source = sources[name]
    if (!source?.path || !SHA.test(source.digest ?? '')) fail(`source ${name} is missing`)
    if (String(source.path).includes(LIVE_TREE)) fail(`source ${name} points at the live v5 run tree`)
    const bytes = await readFile(source.path).catch(() => fail(`source ${name} is unreadable`))
    if (hashBytes(bytes) !== source.digest) fail(`source ${name} digest drifted`)
  }
  if (await realpath(sources.plan.path) !== await realpath(generatorPlan)) fail('sources.plan must be generator/qa_plan_final.md')
  if (await realpath(sources.input_lock.path) !== await realpath(campaignLock)) fail('binding does not reference the campaign input lock')
}

const adapterSourceSha = async ({ outputRoot, caseId }) => {
  const { json } = await readJsonFile(join(outputRoot, caseId, 'source-run.receipt.json'))
  if (!SHA.test(json?.sha256 ?? '')) fail('adapter receipt sha256 is required')
  return json.sha256
}

export const readReducedExactAttempt = async ({ outputRoot, repoRoot, config, identity }) => {
  const opened = await openBinding({ outputRoot, identity })
  await assertSources({ binding: opened.binding, outputRoot, identity })
  const expectedSourceSha = await adapterSourceSha({ outputRoot, caseId: identity.case_id })
  const generatorDir = join(attemptRoot(outputRoot, identity, 'trials'), 'generator')
  const verified = await verifyRun(generatorDir, { expectedSourceSha, expectedTemplateSha: TEMPLATE_SHA })
  const lockPath = opened.binding.sources.input_lock.path
  const lock = JSON.parse((await readFile(lockPath)).toString('utf8'))
  const planBytes = await readFile(opened.binding.sources.plan.path)
  const evidence = await buildReducedExactEvidence({
    identity, config, repoRoot, lock,
    lockCoordinate: { path: lockPath, digest: opened.binding.sources.input_lock.digest },
    bindingCoordinate: { path: opened.path, digest: opened.digest },
    planBytes, planPath: opened.binding.sources.plan.path, planDigest: opened.binding.sources.plan.digest,
    verified,
  })
  return createExactEvaluator({
    expectedIdentity: identity, frozenEvidence: evidence, checkNames: REDUCED_GENERATOR_EXACT_CHECK_NAMES,
  }).evaluate({ identity })
}

export const issueReducedExactAttempt = async ({ outputRoot, repoRoot, config, identity, opened }) => {
  const path = join(attemptRoot(outputRoot, identity, 'evaluations'), 'exact.json')
  if (await access(path).then(() => true, () => false)) {
    const recomputed = await readReducedExactAttempt({ outputRoot, repoRoot, config, identity })
    const [existing, expected] = await Promise.all([readJson(path), readFile(`${path}.sha256`, 'utf8').then(value => value.trim())]); const existingDigest = await hashFile(path)
    if (!same(existing.identity, identity) || existingDigest !== expected) fail('existing receipt is invalid, foreign, changed, or not event-bound')
    if (existing.status === 'valid') {
      if (recomputed.status !== 'valid' || opened?.exact_digest !== existingDigest) fail('existing receipt is invalid, foreign, changed, or not event-bound')
      return { ...existing, issued_receipt: { path, digest: existingDigest, issued: true } }
    }
    if (opened?.exact_digest && opened.exact_digest === existingDigest) fail('event-bound invalid receipt cannot be replaced')
    const recoveryPath = path.replace(/\.json$/, '.recovery-1.json')
    if (recomputed.status !== 'valid') return { ...existing, issued_receipt: { path, digest: existingDigest, issued: true } }
    if (await access(recoveryPath).then(() => true, () => false)) {
      const [recovery, recoveryExpected] = await Promise.all([readJson(recoveryPath), readFile(`${recoveryPath}.sha256`, 'utf8').then(value => value.trim())]); const recoveryDigest = await hashFile(recoveryPath)
      if (recovery.status !== 'valid' || !same(recovery.identity, identity) || recoveryDigest !== recoveryExpected || (opened?.exact_digest && opened.exact_digest !== recoveryDigest)) fail('recovery receipt is invalid, foreign, changed, or disagrees with its event binding')
      return { ...recovery, issued_receipt: { path: recoveryPath, digest: recoveryDigest, issued: true } }
    }
    await writeFile(recoveryPath, JSON.stringify(recomputed), { flag: 'wx' }); const recoveryDigest = await hashFile(recoveryPath); await writeFile(`${recoveryPath}.sha256`, `${recoveryDigest}\n`, { flag: 'wx' })
    return { ...recomputed, issued_receipt: { path: recoveryPath, digest: recoveryDigest, issued: true } }
  }
  const exact = await readReducedExactAttempt({ outputRoot, repoRoot, config, identity })
  await mkdir(resolve(path, '..'), { recursive: true })
  await writeFile(path, JSON.stringify(exact), { flag: 'wx' })
  const digest = await hashFile(path); await writeFile(`${path}.sha256`, `${digest}\n`, { flag: 'wx' })
  return { ...exact, issued_receipt: { path, digest, issued: true } }
}
