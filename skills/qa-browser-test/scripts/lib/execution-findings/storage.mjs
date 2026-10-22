import { mkdir } from 'node:fs/promises'
import { existsSync, readFileSync, readdirSync } from 'node:fs'
import { join } from 'node:path'
import { writeFileAtomic } from '../../../../../lib/json-io.mjs'
import { confinedPath, validateFinding } from './validation.mjs'
import { readCaptureFailures } from './failures.mjs'
import { CATEGORY_DIRS } from './model.mjs'
import { buildFindingIndex, renderFinding, renderFindingIndex } from './presentation.mjs'

export function readExecutionFindings(runDir) {
  const errors = []
  const records = Object.entries(CATEGORY_DIRS).flatMap(([category, dir]) => {
    try {
      const path = confinedPath(runDir, `execution-findings/${dir}`)
      if (!existsSync(path)) return []
      return readdirSync(path).filter((name) => name.endsWith('.json')).map((name) => {
        const record = JSON.parse(readFileSync(confinedPath(runDir, `execution-findings/${dir}/${name}`), 'utf8'))
        validateFinding(runDir, record)
        if (record.schema_version !== 'qbt-execution-finding/v1' || record.category !== category || name !== `${record.record_id}.json`
          || record.record_path !== `execution-findings/${dir}/${record.record_id}.md` || !Array.isArray(record.history)) throw new Error('INVALID_FINDING')
        for (const row of record.history) {
          for (const ref of row.evidence ?? []) confinedPath(runDir, ref)
          if (row.provenance) confinedPath(runDir, row.provenance.source_path)
        }
        return record
      })
    } catch { errors.push({ category, code: 'EXECUTION_FINDINGS_UNREADABLE' }); return [] }
  }).sort((a, b) => a.record_id.localeCompare(b.record_id))
  return { ...buildFindingIndex(records), errors, failures: readCaptureFailures(runDir) }
}
export async function writeRecord(runDir, record) {
  const dir = confinedPath(runDir, `execution-findings/${CATEGORY_DIRS[record.category]}`)
  await mkdir(dir, { recursive: true })
  await writeFileAtomic(join(dir, `${record.record_id}.json`), JSON.stringify(record) + '\n', 'utf8', { mode: 0o600 })
  await writeFileAtomic(join(dir, `${record.record_id}.md`), renderFinding(record), 'utf8', { mode: 0o600 })
  return repairExecutionFindings(runDir)
}
export function assertReadableFindingCategories(index, category) {
  const unsafe = index.errors.some((error) => error.category === category || !index.failures.some((failure) =>
    failure.paused && failure.category === error.category))
  if (unsafe) throw new Error('EXECUTION_FINDINGS_UNREADABLE')
}
export async function repairExecutionFindings(runDir) {
  const index = readExecutionFindings(runDir)
  assertReadableFindingCategories(index)
  if (!index.records.length) return index
  for (const record of index.records) {
    await writeFileAtomic(confinedPath(runDir, record.record_path), renderFinding(record), 'utf8', { mode: 0o600 })
  }
  await writeFileAtomic(confinedPath(runDir, 'execution-findings/index.json'), JSON.stringify(index) + '\n', 'utf8', { mode: 0o600 })
  await writeFileAtomic(confinedPath(runDir, index.index_path), renderFindingIndex(index), 'utf8', { mode: 0o600 })
  return index
}
