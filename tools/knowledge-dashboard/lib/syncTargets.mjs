const fail = (code, message) => Object.assign(new Error(message), { code })
const trim = (value, name) => {
  if (typeof value !== 'string') throw fail('INVALID_SYNC_TARGET', `${name} must be a string`)
  const result = value.trim()
  if (!result || result.length > 128) throw fail('INVALID_SYNC_TARGET', `${name} must be 1-128 characters`)
  return result
}
const tokens = value => String(value).match(/\d+|[^\d]+/g) ?? []
export const codePointCompare = (left, right) => {
  const a = [...left]; const b = [...right]
  for (let index = 0; index < Math.min(a.length, b.length); index += 1) {
    const difference = a[index].codePointAt(0) - b[index].codePointAt(0)
    if (difference) return difference
  }
  return a.length - b.length
}
export const compareRelease = (left, right) => {
  const a = tokens(left); const b = tokens(right)
  for (let index = 0; index < Math.min(a.length, b.length); index += 1) {
    const x = a[index]; const y = b[index]
    if (x === y) continue
    if (/^\d+$/.test(x) && /^\d+$/.test(y)) {
      const numeric = BigInt(x) < BigInt(y) ? -1 : BigInt(x) > BigInt(y) ? 1 : x.length - y.length
      if (numeric) return numeric
    } else {
      const folded = codePointCompare(x.toLowerCase(), y.toLowerCase())
      if (folded) return folded
      const exact = codePointCompare(x, y)
      if (exact) return exact
    }
  }
  return a.length - b.length
}
export const targetKey = ({ source_id, release }) => `${encodeURIComponent(trim(source_id, 'source_id'))}::${encodeURIComponent(trim(release, 'release'))}`
const comparePageId = (left, right) => {
  const a = String(left ?? ''); const b = String(right ?? '')
  if (/^\d+$/.test(a) && /^\d+$/.test(b)) {
    const numeric = BigInt(a) < BigInt(b) ? -1 : BigInt(a) > BigInt(b) ? 1 : a.length - b.length
    if (numeric) return numeric
  }
  return codePointCompare(a, b)
}
const compareTarget = (a, b) => codePointCompare(a.source_id, b.source_id) || compareRelease(a.release, b.release) || comparePageId(a.page_id, b.page_id) || codePointCompare(String(a.title ?? ''), String(b.title ?? ''))
export const normalizeDiscoveredTargets = rows => {
  if (!Array.isArray(rows)) throw fail('SYNC_DISCOVERY_FAILED', 'Release discovery must return targets')
  const keys = new Set()
  const normalized = rows.map(row => {
    const source_id = trim(row?.source_id, 'source_id'); const release = trim(row?.release, 'release')
    const target_key = targetKey({ source_id, release })
    if (keys.has(target_key)) throw fail('DUPLICATE_SYNC_TARGET', `Duplicate sync target "${source_id}/${release}"`)
    keys.add(target_key)
    return Object.freeze({ ...row, source_id, release, target_key, state: row?.state === 'unchanged' ? 'unchanged' : 'changed' })
  }).sort(compareTarget)
  return Object.freeze(normalized)
}
export const selectSyncTargets = (rows, request) => {
  const keys = Object.keys(request ?? {}).sort()
  const validAll = keys.length === 1 && keys[0] === 'scope' && request.scope === 'all-releases'
  const validRelease = keys.length === 2 && keys.join(',') === 'release,scope' && request.scope === 'release' && typeof request.release === 'string'
  if (!validAll && !validRelease) throw fail('INVALID_SYNC_SCOPE', 'Sync request must be exactly all-releases or one release')
  const selected = validAll ? rows : rows.filter(row => row.release === trim(request.release, 'release'))
  return Object.freeze([...selected])
}
