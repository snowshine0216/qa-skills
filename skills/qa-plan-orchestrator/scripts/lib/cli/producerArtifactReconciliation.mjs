import { readdirSync, readFileSync, statSync } from 'node:fs'
import { join, relative, sep } from 'node:path'
import { nowIso } from '../../../../../lib/json-io.mjs'
import { buildIoRecord } from '../../../../../lib/run-trace/events.mjs'
import { appendTrace } from '../../../../../lib/run-trace/writer.mjs'
import { recordTraceWriteFailure } from '../../../../../lib/run-trace/stickyFlag.mjs'
import { classifyQpoArtifact } from './phaseArtifactOwnership.mjs'
import { inspectTracePath } from './materializedInputTrace.mjs'

const MAX_WALK_ENTRIES = 10_000
const MAX_WALK_DEPTH = 8
const MAX_METADATA_BYTES = 1024 * 1024
const MAX_TRACE_BYTES = 32 * 1024 * 1024
const MAX_HASH_BYTES = 8 * 1024 * 1024

const boundedFiles = (root) => {
  const queue = [{ path: root, depth: 0 }]
  const files = []
  let entriesSeen = 0
  while (queue.length > 0) {
    const current = queue.shift()
    const entries = readdirSync(current.path, { withFileTypes: true })
      .sort((left, right) => left.name.localeCompare(right.name))
    for (const entry of entries) {
      entriesSeen += 1
      if (entriesSeen > MAX_WALK_ENTRIES) throw new Error(`artifact walk exceeded ${MAX_WALK_ENTRIES} entries`)
      const fullPath = join(current.path, entry.name)
      if (entry.isDirectory()) {
        if (current.depth >= MAX_WALK_DEPTH) throw new Error(`artifact walk exceeded depth ${MAX_WALK_DEPTH} at ${fullPath}`)
        queue.push({ path: fullPath, depth: current.depth + 1 })
      } else if (entry.isFile()) files.push(fullPath)
    }
  }
  return files.sort()
}

const relativePath = (runDir, path) => relative(runDir, path).split(sep).join('/')

const metadataFor = (path, relPath) => {
  if (!/^context\/risk_traceability_[^/]+\.json$/.test(relPath)) return null
  const size = statSync(path).size
  if (size > MAX_METADATA_BYTES) throw new Error(`risk metadata exceeds ${MAX_METADATA_BYTES} bytes: ${relPath}`)
  return JSON.parse(readFileSync(path, 'utf8'))
}

const readTrace = (runDir) => {
  try {
    const path = join(runDir, 'trace.jsonl')
    if (statSync(path).size > MAX_TRACE_BYTES) throw new Error(`trace exceeds ${MAX_TRACE_BYTES} bytes`)
    return readFileSync(path, 'utf8')
      .split('\n')
      .filter(Boolean)
      .map((line, index) => {
        try { return JSON.parse(line) }
        catch (error) { throw new Error(`trace.jsonl line ${index + 1} is invalid JSON (${error.message})`) }
      })
  } catch (error) {
    if (error.code === 'ENOENT') return []
    throw error
  }
}

const pathKey = ({ stage, direction, path }) => `${stage}::${direction}::${path}`
const traceKey = ({ stage, attempt, direction, path }) => `${stage}::${attempt}::${direction}::${path}`

const latestObservations = (runDir) => readTrace(runDir).reduce((latest, row) => (
  row.kind === 'io' && row.declared === true
    ? new Map(latest).set(pathKey(row), row)
    : latest
), new Map())

const sameFingerprint = (observed, measured) => typeof observed?.sha256 === 'string'
  && observed.sha256.length > 0
  && typeof measured.sha256 === 'string'
  && measured.sha256.length > 0
  && observed.sha256 === measured.sha256

const shouldSkip = (observed, candidate, measured) => {
  if (observed?.present !== true || measured.present !== true) return false
  const sameAttempt = traceKey(observed) === traceKey(candidate)
  if (sameAttempt) return observed.sha256 !== null || measured.sha256 === null
  return sameFingerprint(observed, measured)
}

const candidateFor = ({ runDir, path, phaseId, attempt }) => {
  const relPath = relativePath(runDir, path)
  const ownership = classifyQpoArtifact({ relPath, metadata: metadataFor(path, relPath) })
  if (ownership?.owner !== phaseId) return null
  return {
    stage: phaseId,
    attempt: ownership.attempt ?? attempt,
    direction: ownership.direction ?? 'out',
    path,
  }
}

/**
 * I/O edge: reconcile files that predate a resumed phase's snapshot.
 * Only present paths accepted by the pure producer contract are declared;
 * conditional outputs that do not exist never become promises.
 */
export async function reconcileProducerArtifacts(runDir, { phaseId, attempt } = {}) {
  if (!runDir || !phaseId) return
  try {
    const latest = latestObservations(runDir)
    const candidates = boundedFiles(runDir)
      .map((path) => candidateFor({ runDir, path, phaseId, attempt }))
      .filter(Boolean)
    for (const candidate of candidates) {
      const measured = inspectTracePath(candidate.path, { maxHashBytes: MAX_HASH_BYTES })
      const key = pathKey(candidate)
      const observed = latest.get(key)
      if (shouldSkip(observed, candidate, measured)) continue
      await appendTrace(runDir, buildIoRecord({
        ...candidate,
        timestamp: nowIso(),
        declared: true,
        ...measured,
      }))
      latest.set(key, { ...candidate, declared: true, ...measured })
    }
  } catch (error) {
    console.log(`WARN [run-trace] ${runDir}: producer artifact reconciliation failed (${error.message})`)
    await recordTraceWriteFailure(runDir, {
      reason: `producer artifact reconciliation failed: ${error.message}`,
      at: nowIso(),
    })
  }
}
