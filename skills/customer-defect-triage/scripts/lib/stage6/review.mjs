import { readdir } from 'node:fs/promises'
import { join } from 'node:path'
import { required } from '../stage4/options.mjs'
import { loadJson, writeMarkdown } from '../stage4/persist.mjs'
import { STAGE6_CAPTURES } from '../stageTrust/registry.mjs'

const USAGE = 'render-stage-6-review requires --playwright-dir <dir> --mutation-report <path> --delivery-report <path> --output-dir <dir>'

const header = (commit, tree) => [
  '# Browser Command Delivery Review',
  `candidateCommit: ${commit}`,
  `candidateTree: ${tree}`,
  'status: green',
  '',
]

const section = (title, lines) => [`## ${title}`, ...(lines.length ? lines : ['- none']), '']

const metric = (label, value) => `- ${label}: ${value ?? 'none'}`

const captureLines = (names) => STAGE6_CAPTURES.map((name) =>
  `- ${name}: ${names.includes(name) ? 'present' : 'missing'}`)

const assignmentLines = (report) => [
  metric('status', report.status),
  metric('residualFindingCount', report.residualFindingCount),
  metric('duplicateLogicalMovementCount', report.duplicateLogicalMovementCount),
  metric('duplicateCommentWriteCount', report.duplicateCommentWriteCount),
  metric('staleFenceWriteCount', report.staleFenceWriteCount),
  metric('unreconciledSuccessCount', report.unreconciledSuccessCount),
  metric('commandJournalSha256', report.commandJournalSha256),
  metric('reconciliationSha256', report.reconciliationSha256),
]

const deliveryLines = (report) => [
  metric('status', report.status),
  metric('residualFindingCount', report.residualFindingCount),
  metric('duplicateLogicalDeliveryCount', report.duplicateLogicalDeliveryCount),
  metric('missingWeekendSummaryCount', report.missingWeekendSummaryCount),
  metric('crossChannelReceiptLeakCount', report.crossChannelReceiptLeakCount),
  metric('deliveryOutboxSha256', report.deliveryOutboxSha256),
  metric('inclusionReconciliationSha256', report.inclusionReconciliationSha256),
]

export const renderStage6Review = ({ commit, tree, captureNames, mutation, delivery }) => [
  ...header(commit, tree),
  ...section('Playwright', captureLines(captureNames)),
  ...section('Assignment evidence', assignmentLines(mutation)),
  ...section('Delivery receipts', deliveryLines(delivery)),
].join('\n')

export const runStage6Review = async (args, runtime) => {
  const options = required(args, [
    '--playwright-dir', '--mutation-report', '--delivery-report', '--output-dir',
  ], USAGE)
  const [mutation, delivery, names] = await Promise.all([
    loadJson(runtime, options['--mutation-report'], 'Mutation report'),
    loadJson(runtime, options['--delivery-report'], 'Delivery report'),
    readdir(options['--playwright-dir']),
  ])
  const markdown = renderStage6Review({
    commit: runtime.currentCommit(),
    tree: runtime.currentTree(),
    captureNames: names,
    mutation,
    delivery,
  })
  const path = join(options['--output-dir'], 'browser-command-delivery-review.md')
  await writeMarkdown(path, markdown)
  return { path }
}
