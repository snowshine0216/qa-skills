import { DEFAULT_XMIND_LIMITS, effectiveXMindLimits } from './limits.mjs'

export { DEFAULT_XMIND_LIMITS }

const pathSegments = name => name.split('/').filter(Boolean)
const archiveName = entry => entry.unsafeOriginalName ?? entry.name
const hasTraversal = name => name.startsWith('/') || pathSegments(name).includes('..')
const isNestedArchive = name => /\.(zip|xmind)$/i.test(name)
const baseName = name => pathSegments(name).at(-1) ?? ''
const isSymlink = entry => ((entry.unixPermissions ?? 0) & 0o170000) === 0o120000
const emptyResult = errors => ({
  ok: false, entries: [], uncompressedBytes: 0, errors, representation: 'unknown',
})

async function loadZip(bytes) {
  try {
    const { default: JSZip } = await import('jszip')
    return { zip: await JSZip.loadAsync(bytes) }
  } catch (error) {
    if (error?.code === 'ERR_MODULE_NOT_FOUND') throw error
    const message = error?.message ?? String(error)
    return { error: { code: /encrypted/i.test(message) ? 'encrypted' : 'malformed', message } }
  }
}

const entryErrors = (entry, name, limits) => [
  ...(hasTraversal(name) ? [{ code: 'traversal', message: `entry path escapes the archive root: ${name}` }] : []),
  ...(!entry.dir && isNestedArchive(name) ? [{ code: 'nested-archive', message: `entry is a nested archive payload: ${name}` }] : []),
  ...(pathSegments(name).length > limits.maxPathSegments
    ? [{ code: 'too-many-segments', message: `entry has more than ${limits.maxPathSegments} path segments: ${name}` }]
    : []),
  ...(isSymlink(entry) ? [{ code: 'symlink', message: `symbolic link entries are forbidden: ${name}` }] : []),
]

function inspectEntries(zip, limits) {
  const rawEntries = Object.values(zip.files)
  const countErrors = rawEntries.length > limits.maxEntries
    ? [{ code: 'too-many-entries', message: `entry count ${rawEntries.length} exceeds limit ${limits.maxEntries}` }]
    : []
  const entries = rawEntries.map(entry => {
    const name = archiveName(entry)
    return {
      name,
      dir: Boolean(entry.dir),
      uncompressedSize: entry._data?.uncompressedSize ?? 0,
      compressedSize: entry._data?.compressedSize ?? 0,
      symlink: isSymlink(entry),
    }
  })
  const errors = rawEntries.flatMap((entry, index) => entryErrors(entry, entries[index].name, limits))
  const uncompressedBytes = entries.reduce((sum, entry) => sum + (entry.dir ? 0 : entry.uncompressedSize), 0)
  return { entries, uncompressedBytes, errors: [...countErrors, ...errors] }
}

const representationFor = entries => {
  if (entries.some(entry => !entry.dir && baseName(entry.name) === 'content.json')) return 'zen-json'
  if (entries.some(entry => !entry.dir && baseName(entry.name) === 'content.xml')) return 'legacy-xml'
  return 'unknown'
}

export async function inspectXMindArchive({ bytes, limits = DEFAULT_XMIND_LIMITS }) {
  const effectiveLimits = effectiveXMindLimits(limits)
  if (!bytes?.length) return emptyResult([{ code: 'malformed', message: 'empty input' }])
  if (bytes.length > effectiveLimits.maxCompressedBytes) {
    return emptyResult([{
      code: 'too-large',
      message: `compressed size ${bytes.length} exceeds limit ${effectiveLimits.maxCompressedBytes}`,
    }])
  }
  const { zip, error } = await loadZip(bytes)
  if (error) return emptyResult([error])
  const inspected = inspectEntries(zip, effectiveLimits)
  const errors = inspected.uncompressedBytes > effectiveLimits.maxUncompressedBytes
    ? [...inspected.errors, {
      code: 'declared-too-large',
      message: `declared uncompressed bytes ${inspected.uncompressedBytes} exceeds limit ${effectiveLimits.maxUncompressedBytes}`,
    }]
    : inspected.errors
  const representation = representationFor(inspected.entries)
  const finalErrors = representation === 'unknown'
    ? [...errors, { code: 'missing-content', message: 'archive has neither content.json nor legacy content.xml' }]
    : errors
  return {
    ok: finalErrors.length === 0,
    entries: inspected.entries,
    uncompressedBytes: inspected.uncompressedBytes,
    representation,
    errors: finalErrors,
  }
}
