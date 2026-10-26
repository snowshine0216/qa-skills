import { existsSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { execFileSync } from 'node:child_process'
import { fileURLToPath } from 'node:url'
import { resolveMainRepoRoot } from '../../../../../lib/run-trace/paths.mjs'
import { digestValue } from '../../../../../lib/q4-workflow/evidence/codec.mjs'
import { saveBoundCandidates } from './candidate-intent.mjs'
import { collectDaily } from './collect.mjs'
import { boundConfirmation } from './binding.mjs'
import { dailyWindow } from './window.mjs'
import { indexPublishedDaily } from '../dashboard/daily-intake.mjs'
import { dailyModel } from './model.mjs'
import { hash, json, packagePaths, publishPackage, publishLatest, saveJson, verifiedPackage, withRunLock } from './package.mjs'
const revision = () => execFileSync('git', ['rev-parse', 'HEAD'], { cwd: fileURLToPath(new URL('../../../../../', import.meta.url)), encoding: 'utf8' }).trim()
const defaultRender = async args => (await import('./report.mjs')).writeDailyReport(args)
const resultOf = (paths, report, replay) => ({ apiVersion: 'qa-progress/v1', operation: 'daily', exitCode: 0,
  status: report.status, runId: report.runId, window: report.window, paths, replay,
  effects: { externalWrites: 0, labels: 0, deliveries: 0 } })
async function execute(input, window, paths, deps) {
  const requestPath = join(paths.runDir, 'context/request.json')
  const requestHash = digestValue(input)
  const collectionPath = join(paths.runDir, 'source/collection.json')
  const resumed = existsSync(requestPath) && existsSync(collectionPath)
  if (existsSync(requestPath) && json(requestPath).requestHash !== requestHash) throw new Error('DAILY_RUN_CONFLICT')
  if (verifiedPackage(paths)) {
    const report = json(paths.reportPath)
    publishLatest(paths, report)
    saveJson(join(paths.runDir, 'ledger/status.json'), { status: report.status, complete: true })
    return resultOf(paths, report, true)
  }
  if (!existsSync(requestPath)) saveJson(requestPath, { ...input, window, requestHash, codeRevision: revision() })
  const collection = existsSync(collectionPath) ? json(collectionPath) : await collectDaily(input, { readers: deps.readers(), window })
  if (!existsSync(collectionPath)) saveJson(collectionPath, collection)
  const modelPath = join(paths.runDir, 'work/model.json')
  let report = existsSync(modelPath) ? json(modelPath) : null
  if (!report) {
    const collectionHash = hash(readFileSync(collectionPath))
    const candidatesPath = join(paths.runDir, 'work/candidates.json')
    const candidates = existsSync(candidatesPath) ? json(candidatesPath) : await saveBoundCandidates(collection, input, deps.store, {
      path: join(paths.runDir, 'work/candidate-intent.json'), collectionHash, resumed })
    if (!existsSync(candidatesPath)) saveJson(candidatesPath, candidates)
    const provenance = [{ id: 'source/collection.json', revisionId: collectionHash, hash: collectionHash },
      ...candidates]
    const batch = await boundConfirmation({ now: input.now, actor: input.actor }, {
      path: join(paths.runDir, 'work/confirmation.json'), store: deps.store, window, candidateEvents: collection.candidateEvents })
    const batchRecord = batch.batchId ? await deps.store.read(`qp-batch-${batch.batchId}`) : null
    const batchRefs = batchRecord ? [{ id: batchRecord.receipt.id, revisionId: batchRecord.revisionId, hash: batchRecord.digest }] : []
    const confirmation = { batchId: batch.batchId, items: batch.items, lines: batch.lines,
      backlog: { count: batch.backlog.length, items: batch.backlog, reference: 'confirmation.json' } }
    report = dailyModel({ input, window, collection: { ...collection, gaps: [...collection.gaps, ...batch.gaps], provenance: [...provenance, ...batchRefs] }, confirmation })
  }
  saveJson(modelPath, report)
  await publishPackage({ paths, report, render: deps.render ?? defaultRender, fault: deps.fault })
  saveJson(join(paths.runDir, 'ledger/status.json'), { status: report.status, complete: true })
  return resultOf(paths, report, false)
}
export async function daily(input, deps) {
  const window = dailyWindow(input)
  const root = deps.fixtureRoot ? join(deps.fixtureRoot, 'daily-output') : deps.mainRoot ?? resolveMainRepoRoot({ env: deps.env })
  const paths = packagePaths(root, input.runId)
  return withRunLock(paths, async () => {
    try {
      const result = await execute(input, window, paths, deps)
      return { ...result, reviewIndex: await indexPublishedDaily(root, result, deps.reviewIndexFault) }
    }
    catch (error) {
      if (!['DAILY_RUN_CONFLICT', 'INTEGRITY_FAILURE'].includes(error.message)) {
        saveJson(join(paths.runDir, 'ledger/status.json'), { status: 'failed', complete: false, code: error.message })
      }
      throw error
    }
  })
}
