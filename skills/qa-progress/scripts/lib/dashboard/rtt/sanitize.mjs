const object = value => value && typeof value === 'object' && !Array.isArray(value)
const pick = (value, keys) => !object(value) ? value : Object.fromEntries(
  keys.filter(key => Object.hasOwn(value, key)).map(key => [key, value[key]]))
const mapList = (values, read) => Array.isArray(values) ? values.map(read) : values
const comment = value => pick(value, ['id', 'body', 'created', 'updated', 'createdPrecision'])
const history = value => !object(value) ? value : { ...pick(value, ['id', 'created']),
  items: mapList(value.items, item => pick(item, ['field', 'fromString', 'toString'])) }
const inline = value => !object(value) ? value : { ...pick(value, ['startAt', 'maxResults', 'total']),
  comments: mapList(value.comments, comment) }
const issue = value => !object(value) ? value : { ...pick(value, ['id', 'key', 'self']),
  fields: { ...pick(value.fields, ['labels']), ...(value.fields?.comment == null ? {} : { comment: inline(value.fields.comment) }) } }
function response(value) {
  if (!object(value)) return value
  return { ...value, ...(value.issues == null ? {} : { issues: mapList(value.issues, issue) }),
    ...(value.comments == null ? {} : { comments: mapList(value.comments, comment) }),
    ...(value.values == null ? {} : { values: mapList(value.values, history) }) }
}
const pages = values => mapList(values, page => ({ ...page, ...(page.response == null ? {} : { response: response(page.response) }) }))
const members = values => !object(values) ? values : Object.fromEntries(Object.entries(values).map(([key, value]) =>
  [key, { ...value, ...(value.pages == null ? {} : { pages: pages(value.pages) }),
    ...(value.values == null ? {} : { values: mapList(value.values, history) }) }]))
export function sanitizeProviderPackage(value) {
  return { ...value, search: mapList(value.search, entry => ({ ...entry, pages: pages(entry.pages) })),
    ...(value.comments == null ? {} : { comments: members(value.comments) }),
    ...(value.changelog == null ? {} : { changelog: members(value.changelog) }) }
}
export function sanitizeAcquisition(value) {
  return { ...value, sources: value.sources.map(source => ({ ...source,
    search: { ...source.search, issues: mapList(source.search.issues, issue) } })),
  observations: value.observations.map(original => ({ ...original, issue: issue(original.issue),
    comments: { ...original.comments, entries: mapList(original.comments.entries, comment) },
    history: { ...original.history, entries: mapList(original.history.entries, history) } })) }
}
