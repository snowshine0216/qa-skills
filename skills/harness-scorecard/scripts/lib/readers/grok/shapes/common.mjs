// Helpers shared by the summary-JSON shape parsers. Pure.
import { extractTcIds } from '../../shared/tcIds.mjs'

export const normalizeTriage = (raw) => {
  const text = String(raw ?? '').toLowerCase().replaceAll('_', ' ')
  if (/prod/.test(text)) return 'possible-prod'
  if (/script/.test(text)) return 'script'
  if (/image|baseline/.test(text)) return 'image'
  if (/infra|\benv\b|pipeline/.test(text)) return 'env'
  if (/known/.test(text)) return 'known'
  return null
}

export const splitJob = (value) => {
  const match = String(value ?? '').match(/^(.*?)\s*#(\d+)\s*$/)
  return match ? { job: match[1], build: Number(match[2]) } : { job: value ?? null, build: null }
}

const firstNumber = (...values) => values.find((v) => Number.isInteger(v)) ?? null

export const countsOf = (json) => {
  const o = json.overall && typeof json.overall === 'object' ? json.overall : json.counts ?? json
  const jobs = firstNumber(o.jobs, o.total, o.overall)
  if (jobs === null) return null
  return { jobs, passed: firstNumber(o.passed), failed: firstNumber(o.failed), notAssessed: firstNumber(o.notAssessed, o.not_assessed) }
}

export const dateOf = (json) => json.date ?? (typeof json.generated_at === 'string' ? json.generated_at.slice(0, 10) : null)

const rawIds = (item) => [item.testIds, item.ids, item.id, item.testId, item.test_id].find((v) => v !== undefined && v !== null && v !== '')

export const tcsOf = (item, job) => {
  const raw = rawIds(item)
  const ids = Array.isArray(raw) ? raw.flatMap((v) => extractTcIds(String(v))) : extractTcIds(String(raw ?? ''))
  return ids.length ? ids : [`JOB:${job}`]
}

// One parsed item → entries (one per TC) or a warning. `triageRaw` may come from the item or its bucket.
export const itemEntries = (item, triageRaw, defaults = {}) => {
  const triage = normalizeTriage(triageRaw)
  const { job, build } = splitJob(item.job)
  if (!triage) return { entries: [], warnings: [{ reason: 'UNKNOWN_TRIAGE_CLASS', value: triageRaw ?? null, job }] }
  const base = {
    view: item.view ?? defaults.view ?? null,
    job,
    build: build ?? firstNumber(item.buildNumber, item.build),
    triage,
    handTo: item.handTo ?? null,
    spec: item.spec ?? null,
  }
  return { entries: tcsOf(item, job).map((tc) => ({ view: base.view, job: base.job, build: base.build, tc, triage, handTo: base.handTo, spec: base.spec })), warnings: [] }
}

export const collect = (results) => ({
  entries: results.flatMap((r) => r.entries),
  warnings: results.flatMap((r) => r.warnings),
})
