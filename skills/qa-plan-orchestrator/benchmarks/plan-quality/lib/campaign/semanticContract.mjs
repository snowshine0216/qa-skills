import { join } from 'node:path'

export const SEMANTIC_ROLES = Object.freeze({
  golden: Object.freeze({ judge: 'generated-vs-golden', role: 'qa-plan-comparator' }),
  defect: Object.freeze({ judge: 'generated-vs-defects', role: 'qa-gap-analyzer' }),
})

const same = (left, right) => ['campaign', 'case_id', 'lane', 'trial', 'attempt'].every(key => left?.[key] === right?.[key])
const safe = value => typeof value === 'string' && value.length > 0 && !/[\\/]/.test(value) && value !== '.' && value !== '..'
const identityOk = identity => safe(identity?.campaign) && safe(identity?.case_id) && safe(identity?.lane) && Number.isInteger(identity?.trial) && identity.trial > 0 && Number.isInteger(identity?.attempt) && identity.attempt > 0

export const semanticDestination = ({ outputRoot, identity, judge, run }) => join(outputRoot, 'semantic-archives', identity.campaign, identity.case_id, identity.lane, `trial-${identity.trial}`, `attempt-${identity.attempt}`, judge, `run-${run}`)

export const expectedSemanticGroups = ({ exact, identity = exact?.identity, outputRoot } = {}) => {
  if (!identityOk(identity) || !same(exact?.identity, identity) || exact?.status !== 'valid' || typeof outputRoot !== 'string') throw new Error('SEMANTIC_CONTRACT: trusted valid exact evidence and identity are required')
  const rows = exact.rows ?? []
  if (!Array.isArray(rows) || !rows.every(row => safe(row?.id))) throw new Error('SEMANTIC_CONTRACT: exact rows require unique safe IDs')
  if (new Set(rows.map(row => row.id)).size !== rows.length) throw new Error('SEMANTIC_CONTRACT: exact row IDs must be unique')
  if (!rows.filter(row => row.kind === 'generated').every(row => Array.isArray(row.judges) && row.judges.length === 0)) throw new Error('SEMANTIC_CONTRACT: generated rows must not require judges')
  if (!Object.entries(SEMANTIC_ROLES).every(([kind, contract]) => rows.filter(row => row.kind === kind).every(row => Array.isArray(row.judges) && row.judges.length === 1 && row.judges[0] === contract.judge))) throw new Error('SEMANTIC_CONTRACT: exact row judge does not match its authoritative role')
  const byKind = Object.entries(SEMANTIC_ROLES).flatMap(([kind, contract]) => rows.filter(row => row.kind === kind).map(row => ({ ...contract, id: row.id })))
  if (!rows.every(row => ['golden', 'defect', 'generated'].includes(row.kind))) throw new Error('SEMANTIC_CONTRACT: exact row kind is unsupported')
  return Object.freeze(byKind.length === 0 ? [] : [1, 2].flatMap(run => Object.values(SEMANTIC_ROLES).flatMap(({ judge, role }) => {
    const ids = byKind.filter(row => row.judge === judge).map(row => row.id).toSorted()
    return ids.length ? [Object.freeze({ identity: Object.freeze({ ...identity }), judge, role, run, ids: Object.freeze(ids), destination: semanticDestination({ outputRoot, identity, judge, run }) })] : []
  })))
}

const receiptMetadata = row => ({ schema_version: row?.schema_version, issuer: row?.issuer, status: row?.status, identity: row?.identity, judge: row?.judge, run: row?.run, role: row?.role, source: row?.source, destination: row?.destination, source_digest: row?.source_digest, destination_digest: row?.destination_digest, created: row?.created, no_replace: row?.no_replace, artifact: row?.artifact })

export const validateSemanticGroupRows = ({ rows, group, snapshot }) => {
  const ids = rows.map(row => row?.id).toSorted()
  const representative = rows[0]
  if (!representative || JSON.stringify(ids) !== JSON.stringify(group.ids.toSorted()) || new Set(ids).size !== ids.length) throw new Error('SEMANTIC_CONTRACT: semantic receipt IDs must exactly match the trusted group')
  const metadata = receiptMetadata(representative)
  if (!rows.every(row => JSON.stringify(receiptMetadata(row)) === JSON.stringify(metadata))) throw new Error('SEMANTIC_CONTRACT: semantic receipt rows disagree on archive metadata')
  if (!rows.every(row => row.destination === group.destination && row.judge === group.judge && row.run === group.run && row.role === group.role && same(row.identity, group.identity))) throw new Error('SEMANTIC_CONTRACT: semantic receipt rows violate group coordinates')
  if (!rows.every(row => row.verdict === snapshot.results.verdicts[row.id])) throw new Error('SEMANTIC_CONTRACT: semantic receipt verdict does not match archive snapshot')
  return snapshot
}
