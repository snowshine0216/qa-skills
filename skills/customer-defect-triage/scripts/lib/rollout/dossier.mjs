import { mkdir, writeFile } from 'node:fs/promises'
import { dirname, join } from 'node:path'
import { writeExclusiveFile } from '../stageEntry/persist.mjs'
import { readExistingJson, rejectRealProvenance } from './io.mjs'

const dossierLines = (commit, tree) => [
  `candidateCommit: ${commit}`,
  `candidateTree: ${tree}`,
  'status: green',
  '# Real Rollout Dossier',
  '## Shadow',
  'Observe-only scheduled shadow evidence and its distinct approval.',
  '## Canary',
  'Narrower mutation-and-delivery canary with reread-confirmed mutations and channel receipts.',
  '## Rollback rehearsal',
  'Exercised rollback preserved journals, outboxes, receipts, cursors, reconciliation, holds, audit, and last-known-good reads.',
  '## Cutover',
  'Cutover is approved only after the four distinct hash-bound decisions.',
  '## Automated A5',
  'A5 simulate-rollout is regression-only and cannot prove a real rollout phase.',
]

const payloadLines = (commit, tree) => [
  `candidateCommit: ${commit}`,
  `candidateTree: ${tree}`,
  'status: green',
  '# Canary Delivery Payloads',
  '## Teams hourly',
  '## Teams daily',
  '## Feishu daily',
]

export const renderCanaryPayloads = async ({ commit, tree, outputPath, overwrite = false }) => {
  const markdown = payloadLines(commit, tree).join('\n')
  if (overwrite) {
    await mkdir(dirname(outputPath), { recursive: true })
    await writeFile(outputPath, markdown)
  } else {
    await writeExclusiveFile(outputPath, markdown)
  }
  return { path: outputPath, markdown }
}

export const renderRolloutDossier = async (input, deps = {}) => {
  const realPaths = [
    input.shadowScopePath, input.shadowWindowPath, input.shadowEvidencePath, input.shadowApprovalPath,
    input.canaryScopePath, input.canaryWindowPath, input.canaryEvidencePath, input.canaryApprovalPath,
    input.rollbackReceiptPath, input.rollbackApprovalPath, input.cutoverApprovalPath, input.verificationPath,
  ].filter(Boolean)
  rejectRealProvenance(realPaths)
  const verification = await readExistingJson(input.verificationPath, 'Real verification')
  rejectRealProvenance(realPaths, [verification])
  const commit = input.commit ?? deps.currentCommit()
  const tree = input.tree ?? deps.currentTree()
  const markdown = `${dossierLines(commit, tree).join('\n')}\n`
  const path = join(input.outputDir, 'rollout-dossier.md')
  await mkdir(input.outputDir, { recursive: true })
  await writeFile(path, markdown)
  return { path, markdown }
}
