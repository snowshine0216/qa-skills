import { join } from 'node:path'
import { scenario as policyScenario } from './current-policy.mjs'
import { ledger, providerRows, pull } from '../fixtures.mjs'
import { digest } from '../../../../lib/dashboard/sync/contract.mjs'

export const detail = (value, number = 1) => value.pr.details.find(pr => pr.number === number)
export const searchAt = observedAt => Object.assign(async () => ({ total_count: 5,
  items: providerRows().map(item => ({ ...item, updated_at: observedAt })) }), { pullDetail: async number => pull(number) })
export async function scenario(run) {
  await policyScenario(async context => {
    const rootB = join(context.root, 'ledger-b')
    await ledger(rootB)
    context.transport.searchPage = searchAt('2026-10-30T06:00:00Z')
    await run({ ...context, rootB })
  })
}

// Independently bound capture projections exercise descriptor equality, not a new public query API.
export function rebindLatest(value, change) {
  const input = structuredClone(value), run = input.records[0].prRead.policyCandidates.at(-1)
  const oldId = run.receipt.source.id, source = input.sources.find(source => source.id === oldId)
  const descriptor = structuredClone(run.captured.descriptor)
  change(descriptor)
  source.envelope.prEvidence.acquisition = descriptor
  const sha256 = digest(source.envelope.prEvidence), id = 'github-pr:' + sha256, path = 'synthetic/' + sha256 + '.json'
  Object.assign(source, { id, path, sha256 }); Object.assign(source.envelope, { id, path, sha256 })
  for (const record of input.records) {
    const read = record.prRead
    if (read.sourceId === oldId) read.sourceId = id
    for (const candidate of [...read.provenance, ...read.policyCandidates]) {
      if (candidate.receipt?.source?.id !== oldId) continue
      candidate.captured.descriptor = structuredClone(descriptor); candidate.captured.fingerprint = digest(descriptor)
      candidate.receipt.source = { ...candidate.receipt.source, id, path, sha256 }
      candidate.receipt.actualScope = structuredClone(descriptor)
    }
    record.sourceRevisions = record.sourceRevisions.map(row => row.sourceId === oldId ?
      { ...row, sourceId: id, sourcePath: path, sourceSha256: sha256 } : row)
  }
  return input
}
