// linkRecords: link the run units to the task-metric records of their runs (SPEC-records-only, T40) and take
// each unit's model from them (SPEC-stage-2-receipts §4.5). Pure; inputs are never mutated.
// Which units a record links: recordLinks.mjs. A linked unit gains facts.records = { ids }: the record row
// ids (the cost is read from the records themselves, taskCost.mjs); a record model that replaces the reader's
// hint keeps it as facts.declaredModel. automation-review records link nothing: taskCost reads their cost.
import { isLinkedRecord, isUnit, linksOf } from './recordLinks.mjs'

const NO_MODEL = Object.freeze(['unknown', 'none'])
const knownModel = (m) => typeof m === 'string' && m !== '' && !NO_MODEL.includes(m)

// record.model, else the models its attempts name (a backfilled record can say `unknown` at the top).
const modelsOfRecord = (record) => (knownModel(record.model)
  ? [record.model]
  : (record.facts.attempts ?? []).map((a) => a.model).filter(knownModel))

const declared = (row) => (row.model ? { model: row.model, facts: { modelSource: 'declared' } } : { model: row.model, facts: {} })

// One record model, `mixed` for several, else the declared hint.
const modelFill = (row, records) => {
  const models = [...new Set(records.flatMap(modelsOfRecord))].sort()
  if (models.length === 1) return { model: models[0], facts: { modelSource: 'record' } }
  if (models.length > 1) return { model: 'mixed', facts: { models, modelSource: 'record' } }
  return declared(row)
}

// The reader's model hint, kept when a record replaces it, so a later carry (merge.mjs) can restore it.
const hintOf = (row, fill) => (row.model && fill.facts.modelSource === 'record' ? { declaredModel: row.model } : {})

const withRecords = (row, records) => {
  const fill = modelFill(row, records)
  const refs = { ids: records.map((r) => r.id).sort() }
  return { ...row, model: fill.model, facts: { ...row.facts, records: refs, ...fill.facts, ...hintOf(row, fill) } }
}

// §4.5: a run row with a model hint and no record keeps the hint, marked declared.
const withDeclared = (row) => (isUnit(row) && row.lane !== 'verify' && row.model ? { ...row, facts: { ...row.facts, modelSource: 'declared' } } : row)

export const linkRecords = (rows) => {
  const units = rows.filter(isUnit)
  const links = rows.filter(isLinkedRecord).map((record) => ({ record, ids: linksOf(record, units) }))
  const recordsOf = (id) => links.filter((l) => l.ids.includes(id)).map((l) => l.record)
  return rows.map((row) => {
    if (!isUnit(row)) return row
    const mine = recordsOf(row.id)
    return mine.length ? withRecords(row, mine) : withDeclared(row)
  })
}
