import { parseXmindLeaves } from '../../qa-plan-v2/lib/goldenLeaves.mjs'
import { deriveLeafProjection } from '../../../../strategy-knowledge/scripts/lib/corpus/xmindHierarchy.mjs'

const slug = (value) => String(value || '')
  .toLowerCase()
  .replace(/<p\d+>/gi, '')
  .replace(/[^a-z0-9]+/g, '-')
  .replace(/^-|-$/g, '')

const leafRecord = (path, extra = {}) => {
  const segments = path.split(' > ')
  return {
    id: slug(path),
    path,
    text: segments.at(-1),
    ...extra,
  }
}

const parseIterates = (lines) => lines
  .map((line) => line.match(/^\s*[-*]\s*Iterates:\s*(.+?)\s*=\s*(.+)$/))
  .filter(Boolean)
  .map((match) => ({
    dimension: match[1].trim(),
    values: match[2].split(';').map((value) => value.trim()).filter(Boolean),
  }))

const scenarioTitle = (line) => {
  const leading = line.match(/^\s*[-*]\s*<P\d+>\s*(.+)$/i)
  if (leading) return leading[1].trim()
  const trailing = line.match(/^\s*[-*]\s*(.+?)\s*<P\d+>\s*$/i)
  return trailing?.[1]?.trim() || null
}

const planSections = (lines) => lines.reduce(
  ({ current, values }, line, index) => {
    const section = line.match(/^[-*]\s+([^<].*)$/)
    const scenario = scenarioTitle(line)
    if (section) return { current: section[1].trim(), values }
    if (!scenario) return { current, values }
    const remaining = lines.slice(index + 1)
    const next = remaining.findIndex((candidate) => scenarioTitle(candidate))
    const body = next === -1 ? remaining : remaining.slice(0, next)
    const title = scenario
    return {
      current,
      values: [...values, leafRecord(`${current || 'Uncategorized'} > ${title}`, { iterates: parseIterates(body) })],
    }
  },
  { current: null, values: [] },
).values

const pageSections = (manifest, lines) => {
  const requested = String(manifest.section || 'Key Facts')
  const start = lines.findIndex((line) => line.trim() === `## ${requested}`)
  if (start < 0) return []
  const tail = lines.slice(start + 1)
  const end = tail.findIndex((line) => /^##\s+/.test(line))
  const bounded = end < 0 ? tail : tail.slice(0, end)
  const headings = bounded
    .map((line) => line.match(/^###\s+(.+)$/))
    .filter(Boolean)
    .map((match) => leafRecord(`${requested} > ${match[1].trim()}`))
  if (headings.length) return headings
  return bounded
    .map((line) => line.match(/^-\s+(.+)$/))
    .filter(Boolean)
    .map((match) => match[1].replace(/\*\*/g, '').trim())
    .map((fact) => leafRecord(`${requested} > ${fact}`))
}

export function adaptSource(manifest, content) {
  const text = String(content || '')
  if (manifest.source_kind === 'xmindmark') return parseXmindLeaves(text).map((path) => leafRecord(path))
  if (manifest.source_kind === 'qa-plan-markdown') return planSections(text.split('\n'))
  if (manifest.source_kind === 'confluence-page') return pageSections(manifest, text.split('\n'))
  throw new Error(`unsupported source_kind: ${manifest.source_kind}`)
}

export const adaptHierarchySource = sourceHierarchy => deriveLeafProjection(sourceHierarchy)
