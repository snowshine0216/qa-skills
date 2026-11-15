// Summary shapes, part 1 (Task 13a). Each shape: { id, matches(json), parse(json, defaults) }.
import { collect, itemEntries } from './common.mjs'

const isObject = (v) => v !== null && typeof v === 'object' && !Array.isArray(v)

export const classificationsArray = {
  id: 'classifications-array',
  matches: (json) => Array.isArray(json.classifications),
  parse: (json, defaults) => collect(json.classifications.map((item) => itemEntries(item, item.class, defaults))),
}

export const classificationsBuckets = {
  id: 'classifications-buckets',
  matches: (json) => isObject(json.classifications),
  parse: (json, defaults) =>
    collect(Object.entries(json.classifications).flatMap(([bucket, items]) => (items ?? []).map((item) => itemEntries(item, item.class ?? bucket, defaults)))),
}

const FAILURE_BUCKETS = { scriptFailures: 'script', prodFailures: 'prod', imageFailures: 'image', infraFailures: 'infra' }

export const scriptProdFailures = {
  id: 'script-prod-failures',
  matches: (json) => Array.isArray(json.scriptFailures) && Array.isArray(json.prodFailures),
  parse: (json, defaults) =>
    collect(Object.entries(FAILURE_BUCKETS).flatMap(([key, cls]) => (json[key] ?? []).map((item) => itemEntries(item, item.classification ?? cls, defaults)))),
}
