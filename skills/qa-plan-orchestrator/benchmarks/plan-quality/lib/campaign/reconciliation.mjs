const SHA = /^[0-9a-f]{64}$/
import { SEMANTIC_ROLES } from './semanticContract.mjs'
import { deriveReconciliationProjection, receiptFromSnapshot } from './reconciliationProjection.mjs'
const freeze = value => { if (value && typeof value === 'object' && !Object.isFrozen(value)) { Object.values(value).forEach(freeze); Object.freeze(value) } return value }
const immutable = value => freeze(structuredClone(value))
const same = (left, right) => ['campaign', 'case_id', 'lane', 'trial', 'attempt'].every(key => left?.[key] === right?.[key])
const safe = value => typeof value === 'string' && value.length > 0 && !/[\\/]/.test(value) && value !== '.' && value !== '..'
const validIdentity = value => safe(value?.campaign) && safe(value?.case_id) && safe(value?.lane) && Number.isInteger(value?.trial) && value.trial > 0 && Number.isInteger(value?.attempt) && value.attempt > 0
const coordinate = value => typeof value?.path === 'string' && SHA.test(value?.digest ?? '')
const missing = id => ({ path: `/missing-evidence/reconciliation-${id ?? 'unknown'}.json`, digest: '0'.repeat(64), missing: true })
const contract = judge => Object.values(SEMANTIC_ROLES).find(row => row.judge === judge)?.role ?? null
const validReceipt = (row, identity, judge, run) => row?.judge === judge && row?.role === contract(judge) && row?.run === run && same(row.identity, identity) && coordinate(row.artifact) && SHA.test(row?.source_digest ?? '') && row.source_digest === row.destination_digest && row.receipt?.source === row.source && row.receipt?.destination === row.destination && row.receipt?.source_digest === row.source_digest && row.receipt?.destination_digest === row.source_digest && row.receipt?.created === true && row.receipt?.no_replace === true && ['covered', 'missing'].includes(row?.verdict)
const scoreRows = rows => rows.filter(row => ['covered_exact', 'covered_semantic', 'missing'].includes(row.disposition))
const scenario = value => coordinate(value) && Number.isInteger(value?.line) && value.line > 0 && Number.isInteger(value?.ordinal) && value.ordinal > 0
const generatedCoordinate = value => scenario(value) && typeof value?.title === 'string' && value.title.trim() !== ''
const sameJson = (left, right) => JSON.stringify(left) === JSON.stringify(right)
const validGenerated = (row, answers) => {
  const refs = row?.support_refs
  const reference = ref => answers.get(`${ref?.kind}:${ref?.id}`)?.answer_coordinate
  const sorted = Array.isArray(refs) && refs.every((ref, index) => index === 0 || `${refs[index - 1].kind}:${refs[index - 1].id}`.localeCompare(`${ref.kind}:${ref.id}`) < 0)
  const supported = row?.status === 'covered' && row.unsupported === false && refs?.length > 0 && coordinate(row.answer_coordinate) && sameJson(row.answer_coordinate, refs[0].answer_coordinate)
  const unsupported = row?.status === 'missing' && row.unsupported === true && refs?.length === 0 && row.answer_coordinate === null && (row.support_coordinates ?? []).length === 0
  return /^generated:\d{4}$/.test(row?.id) && Number(row.id.slice(-4)) === row.generated_coordinate?.ordinal && typeof row.priority === 'string' && generatedCoordinate(row.generated_coordinate) && Array.isArray(row.judges) && row.judges.length === 0 && sorted && refs.every(ref => ['golden', 'defect'].includes(ref?.kind) && scenario(ref.answer_coordinate) && sameJson(reference(ref), ref.answer_coordinate)) && sameJson(row.support_coordinates, refs.map(ref => ref.answer_coordinate)) && (supported || unsupported)
}

export const createReconciler = ({ readExactReceipt, readSemanticArchive } = {}) => {
  if (![readExactReceipt, readSemanticArchive].every(fn => typeof fn === 'function')) throw new Error('RECONCILIATION: campaign-owned receipt readers are required')
  const reconcile = async ({ identity, exact_receipt } = {}) => {
    const captured = immutable(identity)
    if (!validIdentity(captured)) throw new Error('RECONCILIATION: complete segment-safe identity is required')
    const exact = await readExactReceipt({ identity: captured, receipt: exact_receipt })
    const base = exact?.status === 'valid' && same(exact?.identity, captured) && Array.isArray(exact?.rows) && exact.rows.length > 0
    const answers = new Map((exact?.rows ?? []).filter(row => ['golden', 'defect'].includes(row?.kind)).map(row => [`${row.kind}:${row.id}`, row]))
    const rows = await Promise.all((exact?.rows ?? []).map(async row => {
      if (row?.kind === 'generated') {
        const valid = base && validGenerated(row, answers)
        const projected = deriveReconciliationProjection({ identity: captured, exact: row, semantic_receipts: [] })
        return { ...projected, evidence_artifact: valid ? projected.evidence_artifact : missing(row?.id), disposition: valid ? projected.disposition : 'invalid' }
      }
      const prescribed = SEMANTIC_ROLES[row?.kind]
      const supplied = Array.isArray(row?.judges) && row.judges.length > 0 && new Set(row.judges).size === row.judges.length && row.judges.every(contract)
      const required = prescribed ? supplied && row.judges.length === 1 && row.judges[0] === prescribed.judge : supplied
      const evidence = coordinate(row?.answer_coordinate) ? row.answer_coordinate : coordinate(row?.generated_coordinate) ? row.generated_coordinate : missing(row?.id)
      const snapshots = required ? await Promise.all(row.judges.flatMap(judge => [1, 2].map(run => readSemanticArchive({ identity: captured, id: row.id, judge, run })))) : []
      const receipts = snapshots.map(snapshot => receiptFromSnapshot({ snapshot, id: row.id }))
      const trusted = base && required && coordinate(evidence) && receipts.length === row.judges.length * 2 && receipts.every((receipt, index) => validReceipt(receipt, captured, row.judges[Math.floor(index / 2)], (index % 2) + 1))
      const verdicts = trusted ? row.judges.map((judge, index) => receipts.slice(index * 2, index * 2 + 2).map(receipt => receipt.verdict)) : []
      const projected = deriveReconciliationProjection({ identity: captured, exact: row, semantic_receipts: receipts })
      return { ...projected, evidence_artifact: trusted ? projected.evidence_artifact : missing(row?.id), disposition: trusted ? projected.disposition : 'invalid' }
    }))
    const scored = scoreRows(rows)
    return immutable({ status: base && rows.every(row => row.disposition !== 'invalid') ? 'valid' : 'invalid', rows, denominators: { eligible: scored.length, covered: scored.filter(row => row.disposition !== 'missing').length, missing: scored.filter(row => row.disposition === 'missing').length } })
  }
  return Object.freeze({ reconcile })
}
