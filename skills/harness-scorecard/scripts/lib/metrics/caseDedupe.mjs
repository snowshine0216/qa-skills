// A case that two pipelines both reviewed (same job, TC and build number: the case key plus build) counts
// once in the overall numbers (SPEC assumption 7). Pure. Only automation-review pipeline-tc rows that carry a
// build are merged, and only across pipelines: the first pipeline (in unit order) that holds the case keeps
// all its copies, a later pipeline's copies are dropped. The same case re-reviewed in one pipeline on another
// day is not this rule's business and counts as before. A pipeline filter or breakdown group leaves one
// pipeline's copies, so each pipeline keeps its own while "All" counts the case once.
import { AREVIEW_ORIGIN, originOf } from '../ledger/origin.mjs'
import { pipelineOf } from './dims.mjs'

const keyOf = (row) => {
  if (row?.lane !== 'pipeline-tc' || originOf(row) !== AREVIEW_ORIGIN) return null
  const { tc, build } = row.facts ?? {}
  return Number.isFinite(build) && typeof tc === 'string' ? `${row.job ?? ''}\u0000${tc}\u0000${build}` : null
}

export const dedupeCaseUnits = (units) => {
  const owner = new Map()
  return units.filter((u) => {
    const key = keyOf(u.row)
    if (key === null) return true
    const pipeline = pipelineOf(u.row)
    if (!owner.has(key)) owner.set(key, pipeline)
    return owner.get(key) === pipeline
  })
}
