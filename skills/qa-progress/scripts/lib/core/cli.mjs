import { digestValue } from '../../../../../lib/q4-workflow/evidence/codec.mjs'
import { readFileSync } from 'node:fs'
import { createEvidenceStore } from '../../../../../lib/q4-workflow/evidence/store.mjs'
import { loadDotenv } from '../../../../../lib/env.mjs'
import { liveRequest, packageRequest } from '../sources/adapters.mjs'
import { liveSearchPage, packageSearchPage } from '../sources/github-adapters.mjs'
import { historyQaPlansRead } from '../history/qa-plans.mjs'
import { captureHistory } from '../history/capture.mjs'
import { daily } from '../daily/run.mjs'
import { collect } from '../operations/collect.mjs'
import { status } from '../operations/status.mjs'
import { backfill } from '../operations/backfill.mjs'
import { record } from '../operations/record.mjs'
import { runLabels, createFakeLabelWriter, createRealLabelWriter } from '../rtt/labels.mjs'
import { liveRttRead, packageRttRead } from '../sources/rtt-adapters.mjs'
import { qaPlansRead } from '../sources/qa-plans-adapter.mjs'
import { draftRca } from '../rca/dispatch.mjs'
import { createDraftOnlyRcaOwner } from '../rca/owner.mjs'
import { reviewBatch } from '../rca/review-batch.mjs'
import { carryLessons, createKnowledgeOwner } from '../lessons/carry.mjs'
import { prepareDigest, createFakeDelivery, createRealDelivery } from '../digest/prepare.mjs'
import { selectGoals } from '../goals/select.mjs'
import { replay } from '../operations/replay.mjs'
import { report } from '../operations/report.mjs'
import { reviewFix } from '../review/fix-review.mjs'
import { approvedReviewerOf } from '../confirm/reviewer.mjs'
import { confirmBatch } from '../confirm/batch.mjs'
import { confirm } from '../confirm/confirm.mjs'
import { operationFailure } from './failure.mjs'
import { OPERATIONS, parseOptions } from './options.mjs'

const USAGE = 'qa-progress <capture-history|daily|collect|status|backfill|record|labels|draft-rca|review-batch|carry-lessons|prepare-digest|select-goals|replay|report|review-fix|confirm-batch|confirm> --input <JSON> [--fixture-root <temp store> | --main-root <primary checkout>] [--source-package <retained JSON>] [--fc-fixture-root <fc store>] [--label-writer fake|real] [report: --period week --as-of <instant>]'

function readJson(path) {
  try { return JSON.parse(readFileSync(path, 'utf8')) } catch { throw new Error('INVALID_JSON_INPUT') }
}

const informational = operation => (operation === '--help'
  ? { apiVersion: 'qa-progress/v1', exitCode: 0, usage: USAGE,
    limit: 'Collection records source reads only; it never runs repairs, FC, CI, RCA, labels or deliveries.' }
  : { apiVersion: 'qa-progress/v1', exitCode: 0, loaded: true, operations: OPERATIONS, operationalProof: false })

// An owner wrapper names itself; a conflicting owner in the input is refused.
function withOwner(input, owner) {
  if (!owner) return input
  if (input?.owner !== undefined && input.owner !== owner) throw new Error('INVALID_REQUEST')
  return { ...input, owner }
}

function labelWriter(options, input) {
  if ((options['--label-writer'] ?? 'fake') === 'real') return createRealLabelWriter()
  return createFakeLabelWriter({ fault: input.writerFault ?? null })
}

const OPERATION_RUNNERS = {
  status: (input, deps) => status(input, deps),
  backfill: (input, { store }) => backfill(input, { store }),
  record: (input, { store }) => record(input, { store }),
  labels: (input, deps) => runLabels(input, { store: deps.store, writer: labelWriter(deps.options, input) }),
  'draft-rca': (input, deps) => draftRca(input, { store: deps.store, rcaOwner: createDraftOnlyRcaOwner(deps.options['--rca-owner-root']) }),
  'review-batch': (input, deps) => reviewBatch(input, { store: deps.store }),
  'carry-lessons': (input, deps) => carryLessons(input, { store: deps.store,
    knowledgeOwner: createKnowledgeOwner(deps.options['--knowledge-root']) }),
  'prepare-digest': (input, deps) => {
    const writer = (deps.options['--delivery-writer'] ?? 'fake') === 'real' ? createRealDelivery()
      : createFakeDelivery({ fault: input.writerFault ?? null })
    return prepareDigest(input, { store: deps.store, delivery: writer })
  },
  'select-goals': (input, deps) => selectGoals(input, { store: deps.store }),
  replay: (input, deps) => replay(input, { store: deps.store, readers: sourceReaders(deps.options, deps) }),
  report: (input, deps) => report(input, { store: deps.store, period: deps.options['--period'], asOf: deps.options['--as-of'] }),
  'review-fix': (input, deps) => reviewFix(input, { store: deps.store, approvedReviewer: approvedReviewerOf(deps) }),
  'confirm-batch': (input, deps) => confirmBatch(input, { store: deps.store }),
  confirm: (input, deps) => confirm(input, { store: deps.store, approvedReviewer: approvedReviewerOf(deps) }),
}

// Retained packages replace both read boundaries; otherwise the live read-only adapters are used.
// The qa-plans tree is always local and read-only; its root is QA_PLANS_ROOT from the environment or shared .env.
function sourceReaders(options, deps) {
  const qaPlans = options.operation === 'capture-history' ? historyQaPlansRead(qaPlansRootOf(deps))
    : qaPlansRead(qaPlansRootOf(deps), { requireSummary: options.operation === 'daily' })
  if (!options['--source-package']) return { jira: liveRequest(), github: liveSearchPage(), rtt: liveRttRead(), qaPlans }
  const sourcePackage = readJson(options['--source-package'])
  return { jira: packageRequest(sourcePackage), github: packageSearchPage(sourcePackage), rtt: packageRttRead(sourcePackage), qaPlans }
}

function qaPlansRootOf({ env, localConfig }) {
  if (env.QA_PLANS_ROOT) return env.QA_PLANS_ROOT
  try { return localConfig()?.QA_PLANS_ROOT ?? null } catch { return null }
}

function fcStoreOf(options, env) {
  if (!options['--fc-fixture-root'] && !options['--main-root']) return null
  return createEvidenceStore({ mainRoot: options['--main-root'], fixtureRoot: options['--fc-fixture-root'], env, collection: 'fc' })
}

export async function runQaProgressCli(argv, { env = process.env, localConfig = loadDotenv, dailyRenderer, dailyFault } = {}) {
  try {
    const options = parseOptions(argv)
    if (options.operation.startsWith('--')) return informational(options.operation)
    const input = withOwner(readJson(options['--input']), options['--owner'])
    if (options.operation === 'capture-history') return await captureHistory(input, {
      fixtureRoot: options['--fixture-root'], mainRoot: options['--main-root'], env,
      readers: sourceReaders(options, { env, localConfig }),
      sourcePackageDigest: options['--source-package'] ? digestValue(readJson(options['--source-package'])) : null })
    const store = createEvidenceStore({ mainRoot: options['--main-root'], fixtureRoot: options['--fixture-root'], env,
      collection: 'progress' })
    const deps = { store, fcStore: fcStoreOf(options, env), options, env, localConfig }
    if (options.operation === 'daily') return await daily(input, { store, readers: () => sourceReaders(options, deps),
      fixtureRoot: options['--fixture-root'], mainRoot: options['--main-root'], env, render: dailyRenderer, fault: dailyFault })
    if (options.operation === 'collect') return await collect(input, { store, readers: sourceReaders(options, deps) })
    return await OPERATION_RUNNERS[options.operation](input, deps)
  } catch (error) { return operationFailure(error) }
}
