import { CONTEXT_FIELDS, parseOriginRequest } from './originContext.mjs'

const KEY = /^[A-Z][A-Z0-9]+-[A-Z0-9]+$/
const HEX = /^[a-f0-9]{64}$/
const SHA = /^sha256:([a-f0-9]{64})$/

const invalid = () => ({ error: 'invalid_query' })

function normalizeRevision(value) {
  if (value == null) return { value: null }
  if (typeof value !== 'string') return invalid()
  if (HEX.test(value)) return { value }
  const prefixed = value.match(SHA)
  return prefixed ? { value: prefixed[1] } : invalid()
}

function parsePathKey(pathname) {
  const segment = urlPathTail(pathname)
  let decoded
  try { decoded = decodeURIComponent(segment) } catch { return invalid() }
  return KEY.test(decoded) ? { key: decoded } : invalid()
}

function urlPathTail(pathname) {
  const parts = String(pathname ?? '').split('/').filter(Boolean)
  return parts.at(-1) ?? ''
}

export function originContextForCase(context) {
  if (context == null) return null
  return Object.freeze(Object.fromEntries(CONTEXT_FIELDS.map((key) => [
    key, key === 'caseRevision' ? null : context[key],
  ])))
}

export function parseCaseRequest(url, { detail = false } = {}) {
  const origin = parseOriginRequest(url)
  if (origin.error) return origin
  const values = url.searchParams.getAll('caseRevision')
  if (values.length > 1 || values[0] === '') return invalid()
  const fromQuery = values.length === 1 ? normalizeRevision(values[0]) : { value: null }
  if (fromQuery.error) return fromQuery
  const key = detail ? parsePathKey(url.pathname) : { key: origin.key }
  if (key.error) return key
  if (detail && key.key == null) return invalid()
  if (origin.context == null) {
    return { scope: origin.scope, filter: origin.filter, context: null, key: key.key }
  }
  const fromContext = normalizeRevision(origin.context.caseRevision)
  if (fromContext.error) return fromContext
  if (values.length === 1 && fromContext.value != null && fromQuery.value !== fromContext.value) return invalid()
  return {
    scope: origin.scope, filter: origin.filter, key: key.key,
    context: {
      ...origin.context,
      caseRevision: values.length === 1 ? fromQuery.value : fromContext.value,
    },
  }
}
