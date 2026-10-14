import { createHash } from 'node:crypto'
import { closeSync, constants, fstatSync, lstatSync, openSync, readSync, readdirSync,
  realpathSync, statSync } from 'node:fs'
import { isAbsolute, join, normalize, relative, resolve, sep } from 'node:path'

const MAX_FINDINGS_BYTES = 8 * 1024 * 1024
const DEFAULT_IO = Object.freeze({ closeSync, constants, fstatSync, lstatSync, openSync, readSync,
  readdirSync, realpathSync, statSync })
const digest = (bytes) => createHash('sha256').update(bytes).digest('hex')
const sourceMeta = (path, state = 'missing') => ({
  path, state, digest: null, modified_at: null, cursor: null,
})
const rejected = (source, kind, detail) => ({ value: null,
  error: { source, kind, ...(detail ? { detail } : {}) }, meta: sourceMeta(source, kind) })
const missing = (source, required) => required ? rejected(source, 'missing')
  : { value: null, error: null, meta: sourceMeta(source) }
const inside = (root, path) => {
  const offset = relative(root, path)
  return offset === '' || (offset !== '..' && !offset.startsWith(`..${sep}`) && !isAbsolute(offset))
}
const canonicalUnit = (path) => {
  const parts = path.split(sep)
  return parts.length === 3 && ['scenarios', 'objects'].includes(parts[0])
    && parts[1].length > 0 && parts[2] === 'findings.jsonl'
}
const sameIdentity = (left, right) => left.dev === right.dev && left.ino === right.ino
const sameVersion = (left, right) => sameIdentity(left, right) && left.size === right.size
  && left.mtimeMs === right.mtimeMs && left.ctimeMs === right.ctimeMs
const errorKind = (error) => ['ENOENT', 'ENOTDIR'].includes(error?.code) ? 'missing'
  : error?.code === 'ELOOP' ? 'identity_changed' : 'unreadable'
const readFlags = (io) => {
  const values = [io.constants?.O_RDONLY, io.constants?.O_NOFOLLOW, io.constants?.O_NONBLOCK]
  return values.every(Number.isInteger) ? values.reduce((flags, value) => flags | value, 0) : null
}
const observePath = (io, path) => {
  try { io.lstatSync(path); return { present: true } } catch (error) {
    return ['ENOENT', 'ENOTDIR'].includes(error?.code) ? { present: false } : { error }
  }
}

function resolveCandidate({ runDir, path, source, kind }) {
  if (typeof path !== 'string' || !path || normalize(path) !== path) {
    return rejected(source, 'noncanonical_path')
  }
  const lexicalRoot = resolve(runDir)
  const candidate = isAbsolute(path) ? path : resolve(lexicalRoot, path)
  if (!inside(lexicalRoot, candidate)) return rejected(source, 'outside_run_dir')
  const relativePath = relative(lexicalRoot, candidate)
  const canonical = kind === 'summary' ? relativePath === 'findings_summary.json' : canonicalUnit(relativePath)
  return canonical ? { candidate, relativePath } : rejected(source, 'noncanonical_path')
}

function physicalPath(io, root, candidate, relativePath, source) {
  const physical = io.realpathSync(candidate)
  if (!inside(root, physical)) return rejected(source, 'outside_run_dir')
  if (relative(root, physical) !== relativePath) return rejected(source, 'identity_changed')
  return { physical }
}

function verifiedPath(io, root, candidate, relativePath, fdInfo, source) {
  const resolved = physicalPath(io, root, candidate, relativePath, source)
  if (resolved.error) return resolved
  const info = io.statSync(resolved.physical)
  if (!info.isFile()) return rejected(source, 'nonregular')
  if (!sameIdentity(fdInfo, info)) return rejected(source, 'identity_changed')
  return { info }
}

function readBounded(io, fd) {
  const buffer = Buffer.allocUnsafe(MAX_FINDINGS_BYTES + 1)
  let total = 0
  while (total < buffer.length) {
    const count = io.readSync(fd, buffer, { offset: total, length: buffer.length - total, position: total })
    if (count === 0) break
    total += count
  }
  return buffer.subarray(0, total)
}

function parseBytes(bytes, format) {
  const raw = bytes.toString('utf8')
  if (format !== 'jsonl') return JSON.parse(raw)
  return raw.split('\n').flatMap((line, index, lines) => {
    if (!line) return []
    try { return [JSON.parse(line)] } catch (error) {
      if (index === lines.length - 1 && !raw.endsWith('\n')) return []
      throw error
    }
  })
}

function accepted(source, bytes, value, info, format) {
  const sample = format === 'jsonl' || Array.isArray(value) ? value[0] : value
  const cursor = format === 'jsonl' || Array.isArray(value) ? value.length
    : Array.isArray(value?.events) ? value.events.length : null
  return { value, error: null, meta: { path: source, state: 'available', digest: digest(bytes),
    modified_at: info.mtime.toISOString(), cursor,
    schema: sample?.schema_version ?? sample?.coverage_contract_version ?? null } }
}

export function readConfinedFindings({ runDir, path, source, kind, format, required = false },
  { io = DEFAULT_IO } = {}) {
  const target = resolveCandidate({ runDir, path, source, kind })
  if (target.error) return target
  const observation = observePath(io, target.candidate)
  if (observation.error) return rejected(source, errorKind(observation.error), observation.error.message)
  if (!observation.present) return missing(source, required)
  let fd
  try {
    const root = io.realpathSync(runDir)
    const initial = physicalPath(io, root, target.candidate, target.relativePath, source)
    if (initial.error) return initial
    const flags = readFlags(io)
    if (flags === null) return rejected(source, 'unreadable', 'safe descriptor flags unavailable')
    fd = io.openSync(target.candidate, flags)
    const before = io.fstatSync(fd)
    if (!before.isFile()) return rejected(source, 'nonregular')
    const namedBefore = verifiedPath(io, root, target.candidate, target.relativePath, before, source)
    if (namedBefore.error) return namedBefore
    if (before.size > MAX_FINDINGS_BYTES) return rejected(source, 'too_large', `${before.size} bytes exceeds ${MAX_FINDINGS_BYTES}`)
    const bytes = readBounded(io, fd)
    const after = io.fstatSync(fd)
    const namedAfter = verifiedPath(io, root, target.candidate, target.relativePath, after, source)
    if (namedAfter.error) return namedAfter
    if (bytes.length > MAX_FINDINGS_BYTES || after.size > MAX_FINDINGS_BYTES) {
      return rejected(source, 'too_large', `${Math.max(bytes.length, after.size)} bytes exceeds ${MAX_FINDINGS_BYTES}`)
    }
    if (!sameVersion(before, after) || !sameVersion(after, namedAfter.info)) {
      return rejected(source, 'identity_changed')
    }
    return accepted(source, bytes, parseBytes(bytes, format), after, format)
  } catch (error) {
    const kindName = error instanceof SyntaxError ? 'corrupt' : errorKind(error)
    return rejected(source, kindName, error.message)
  } finally {
    if (typeof fd === 'number') try { io.closeSync(fd) } catch { /* descriptor already closed */ }
  }
}

function directoryIdentity(io, root, path, container, source) {
  const physical = io.realpathSync(path)
  if (!inside(root, physical) || relative(root, physical) !== container) {
    return rejected(source, inside(root, physical) ? 'identity_changed' : 'outside_run_dir')
  }
  const info = io.statSync(physical)
  return info.isDirectory() ? { info } : rejected(source, 'nonregular')
}

export function enumerateFindingsContainer(runDir, container, { io = DEFAULT_IO } = {}) {
  const path = join(runDir, container)
  try {
    const observation = observePath(io, path)
    if (observation.error) throw observation.error
    if (!observation.present) return { paths: [], error: null }
    const root = io.realpathSync(runDir)
    const before = directoryIdentity(io, root, path, container, container)
    if (before.error) return { paths: [], error: before.error }
    const paths = io.readdirSync(path, { withFileTypes: true })
      .filter((entry) => entry.isDirectory() || entry.isSymbolicLink())
      .map((entry) => join(path, entry.name, 'findings.jsonl'))
    const after = directoryIdentity(io, root, path, container, container)
    if (after.error) return { paths: [], error: after.error }
    return sameIdentity(before.info, after.info) ? { paths, error: null }
      : { paths: [], error: rejected(container, 'identity_changed').error }
  } catch (error) {
    return { paths: [], error: rejected(container, errorKind(error), error.message).error }
  }
}
