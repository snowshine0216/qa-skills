import { relative } from 'node:path'

const phaseLabel = (stage) => String(stage || '')
  .replace(/^phase/i, 'Phase ')
  .replace('_', '.')

const normalizePath = (path, runDir) => {
  const value = String(path || '').replaceAll('\\', '/')
  const root = String(runDir || '').replaceAll('\\', '/').replace(/\/$/, '')
  if (root && value.startsWith(`${root}/`)) return value.slice(root.length + 1)
  if (!value.startsWith('/')) return value.replace(/^\.\//, '')
  const rel = relative(runDir, value).replaceAll('\\', '/')
  return rel.startsWith('../') ? value : rel
}

const uniqueLabels = (records) => [...new Set(records.map((record) => phaseLabel(record.stage)))].join(', ') || 'untraced'

export function parseTraceRecords(text) {
  return String(text || '').split('\n').filter(Boolean).flatMap((line) => {
    try { return [JSON.parse(line)] } catch { return [] }
  })
}

export function traceLineageFor(path, records, runDir) {
  const normalized = normalizePath(path, runDir)
  const matching = records.filter((record) => record?.kind === 'io'
    && normalizePath(record.path, runDir) === normalized
    && record.present === true)
  const outputs = matching.filter((record) => record.direction === 'out')
  const inputs = matching.filter((record) => record.direction === 'in')
  const declarations = [
    ...(outputs.some((record) => record.declared) ? ['declared output'] : []),
    ...(inputs.some((record) => record.declared) ? ['declared input'] : []),
    ...(matching.some((record) => !record.declared) ? ['observed undeclared'] : []),
  ]
  return {
    producedBy: uniqueLabels(outputs),
    consumedBy: uniqueLabels(inputs),
    declaredStatus: declarations.join(', ') || 'untraced',
    provenance: matching.length > 0 ? 'trace I/O' : 'untraced',
  }
}
