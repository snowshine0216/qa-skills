// Summary shapes, part 2 (Task 13b). Each shape: { id, matches(json), parse(json, defaults) }.
import { collect, countsOf, itemEntries } from './common.mjs'

const dedupe = (entries) => [...new Map(entries.map((e) => [`${e.job}::${e.tc}`, e])).values()]

export const itemsShape = {
  id: 'items',
  matches: (json) => Array.isArray(json.items),
  parse: (json, defaults) => {
    const lists = [json.items, json.scriptFailures ?? [], json.prodFailures ?? []]
    const out = collect(lists.flat().map((item) => itemEntries(item, item.classification, defaults)))
    return { ...out, entries: dedupe(out.entries) }
  },
}

export const failuresCls = {
  id: 'failures-cls',
  matches: (json) => Array.isArray(json.failures) && json.failures.some((f) => 'cls' in f),
  parse: (json, defaults) => collect(json.failures.map((item) => itemEntries(item, item.cls, defaults))),
}

const RE_BUCKETS = { product: 'prod', script: 'script', image: 'image', infra: 'infra', env: 'env' }

export const reBuckets = {
  id: 're-buckets',
  matches: (json) => Object.keys(RE_BUCKETS).some((key) => Array.isArray(json[key])),
  parse: (json, defaults) =>
    collect(Object.entries(RE_BUCKETS).flatMap(([key, cls]) => (Array.isArray(json[key]) ? json[key] : []).map((item) => itemEntries(item, item.class ?? cls, defaults)))),
}

export const countsOnly = {
  id: 'counts-only',
  matches: (json) => countsOf(json) !== null,
  parse: () => ({ entries: [], warnings: [{ reason: 'COUNTS_ONLY' }] }),
}

// not_assessed: [{ job, reason }] in any TC-level shape → one 'not-assessed' row per job.
export const notAssessedEntries = (json, defaults) =>
  (Array.isArray(json.not_assessed) ? json.not_assessed : []).map((item) => ({
    view: item.view ?? defaults.view ?? null, job: item.job, build: null, tc: `JOB:${item.job}`, triage: 'not-assessed', handTo: null, spec: null,
  }))
