// XMind archive safety inspection (spec §6, plan Task 9). Rejects unsafe
// or malformed .xmind payloads before any conversion is attempted. Reads
// only zip *metadata* (central-directory declared sizes) for the byte-sum
// guard — never fully decompresses entries. I/O-ish: jszip works entirely
// in-memory, no filesystem/network access.
import JSZip from 'jszip'

export const DEFAULT_XMIND_LIMITS = Object.freeze({
  maxCompressedBytes: 25 * 1024 * 1024,
  maxUncompressedBytes: 100 * 1024 * 1024,
  maxEntries: 2000,
  maxPathSegments: 8,
  maxConvertedBytes: 2 * 1024 * 1024,
})

function pathSegments(name) {
  return name.split('/').filter(Boolean)
}

function hasTraversal(name) {
  if (name.startsWith('/')) return true
  return pathSegments(name).includes('..')
}

function isNestedArchive(name) {
  return /\.(zip|xmind)$/i.test(name)
}

function baseName(name) {
  const segments = pathSegments(name)
  return segments[segments.length - 1] || ''
}

function emptyResult(errors) {
  return { ok: false, entries: [], uncompressedBytes: 0, errors }
}

async function loadZip(bytes) {
  try {
    return { zip: await JSZip.loadAsync(bytes) }
  } catch (err) {
    const message = err && err.message ? err.message : String(err)
    const code = /encrypted/i.test(message) ? 'encrypted' : 'malformed'
    return { error: { code, message } }
  }
}

function inspectEntries(zip, limits) {
  const rawEntries = Object.values(zip.files)
  const errors = []
  if (rawEntries.length > limits.maxEntries) {
    errors.push({
      code: 'too-many-entries',
      message: `entry count ${rawEntries.length} exceeds limit ${limits.maxEntries}`,
    })
  }

  const entries = []
  let uncompressedBytes = 0
  for (const entry of rawEntries) {
    const name = entry.name
    const uncompressedSize = entry._data?.uncompressedSize ?? 0
    const compressedSize = entry._data?.compressedSize ?? 0
    entries.push({ name, dir: Boolean(entry.dir), uncompressedSize, compressedSize })
    if (!entry.dir) uncompressedBytes += uncompressedSize

    if (hasTraversal(name)) {
      errors.push({ code: 'traversal', message: `entry path escapes the archive root: ${name}` })
    }
    if (!entry.dir && isNestedArchive(name)) {
      errors.push({ code: 'nested-archive', message: `entry is a nested archive payload: ${name}` })
    }
    if (pathSegments(name).length > limits.maxPathSegments) {
      errors.push({
        code: 'too-many-segments',
        message: `entry has more than ${limits.maxPathSegments} path segments: ${name}`,
      })
    }
  }

  return { entries, uncompressedBytes, errors }
}

export async function inspectXMindArchive({ bytes, limits = DEFAULT_XMIND_LIMITS }) {
  const effectiveLimits = { ...DEFAULT_XMIND_LIMITS, ...limits }
  const sizeErrors = []

  if (!bytes || bytes.length === 0) {
    return emptyResult([{ code: 'malformed', message: 'empty input' }])
  }

  if (bytes.length > effectiveLimits.maxCompressedBytes) {
    return emptyResult([
      {
        code: 'too-large',
        message: `compressed size ${bytes.length} exceeds limit ${effectiveLimits.maxCompressedBytes}`,
      },
    ])
  }

  const { zip, error } = await loadZip(bytes)
  if (error) return emptyResult([...sizeErrors, error])

  const { entries, uncompressedBytes, errors } = inspectEntries(zip, effectiveLimits)

  if (uncompressedBytes > effectiveLimits.maxUncompressedBytes) {
    errors.push({
      code: 'declared-too-large',
      message: `declared uncompressed bytes ${uncompressedBytes} exceeds limit ${effectiveLimits.maxUncompressedBytes}`,
    })
  }

  const hasContentJson = entries.some((e) => !e.dir && baseName(e.name) === 'content.json')
  const hasContentXml = entries.some((e) => !e.dir && baseName(e.name) === 'content.xml')
  if (!hasContentJson && !hasContentXml) {
    errors.push({ code: 'missing-content', message: 'archive has neither content.json nor legacy content.xml' })
  }

  return { ok: errors.length === 0, entries, uncompressedBytes, errors }
}
