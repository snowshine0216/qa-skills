import { existsSync } from 'node:fs'
import { runDirFor } from './layout.mjs'

const SOURCE_KIND = 'managed'
const RESERVED_RUN_PREFIX = 'pq-'
const isReservedRunId = runId => String(runId ?? '').startsWith(RESERVED_RUN_PREFIX)

const entryFor = row => Object.freeze({
  sourceKind: SOURCE_KIND,
  dashboardKey: row.run_id,
  runDir: row.run_dir,
  identity: Object.freeze({ skill: row.skill, feature: row.feature, run_id: row.run_id }),
  readOnly: false,
  indexRow: Object.freeze({ ...row, source_kind: SOURCE_KIND, dashboard_key: row.run_id, read_only: false }),
})

export function createManagedRunSource({ collectRows } = {}) {
  return Object.freeze({
    sourceKind: SOURCE_KIND,
    list(context) {
      if (typeof collectRows !== 'function') return { entries: [], errors: [] }
      const { rows, walkErrors } = collectRows(context)
      const reserved = rows.filter(row => isReservedRunId(row.run_id))
      return {
        entries: rows.filter(row => !isReservedRunId(row.run_id)).map(entryFor),
        errors: reserved.map(row => `managed run ${row.run_id} rejected: pq- is a reserved dashboard namespace`),
        walkErrors,
      }
    },
    resolve({ mainRoot }, { skill, feature, runId } = {}) {
      if (isReservedRunId(runId)) return null
      let runDir
      try { runDir = runDirFor(mainRoot, skill, feature, runId) } catch { return null }
      if (existsSync(runDir)) {
        return Object.freeze({
          sourceKind: SOURCE_KIND,
          dashboardKey: runId,
          runDir,
          identity: Object.freeze({ skill, feature, run_id: runId }),
          readOnly: false,
        })
      }
      return null
    },
  })
}
