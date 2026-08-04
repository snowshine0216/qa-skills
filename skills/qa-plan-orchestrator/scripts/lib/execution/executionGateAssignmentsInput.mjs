// Create-only run-local pair storage and CLI for execution-gate assignments.
import { basename, resolve } from 'node:path'
import { pathToFileURL } from 'node:url'
import { writeFileAtomicExclusive } from '../../../../../lib/json-io.mjs'
import {
  canonicalExecutionGateAssignments,
  executionGateAssignmentsError,
  executionGateAssignmentsIntegrityError,
  isObject,
  nonEmpty,
  resolveExecutionGateAssignmentPaths,
  validateExecutionGateAssignmentsDocument,
} from './executionGateAssignmentsDocument.mjs'
import {
  assertExecutionGateAssignmentsWriteContext,
  executionGateAssignmentsEntryExists,
  prepareExecutionGateAssignmentsSnapshot,
  readExecutionGateAssignmentsSnapshot,
  readExecutionGateAssignmentsText,
  readValidatedExecutionGateAssignments,
  validateExecutionGateAssignmentsSource,
} from './executionGateAssignmentsSource.mjs'

export { validateExecutionGateAssignmentsDocument } from './executionGateAssignmentsDocument.mjs'
export {
  prepareExecutionGateAssignmentsSnapshot,
  validateExecutionGateAssignmentsSource,
} from './executionGateAssignmentsSource.mjs'

const PROVENANCE_SCHEMA_VERSION = 1
const SOURCE_CONFLICT_REMEDY = 'Omit --execution-gate-assignments-file or repeat a semantically identical source to resume. If accountability intentionally changed, start a new run.'
const RECOVERY_SOURCE_CONFLICT_REMEDY = 'Repeat the original semantically identical --execution-gate-assignments-file source to complete recovery. If accountability intentionally changed, start a new run.'

function buildProvenance(source) {
  return {
    schema_version: PROVENANCE_SCHEMA_VERSION,
    source_basename: source.sourceBasename,
    sha256: source.digest,
  }
}

async function readProvenance(path, runRoot) {
  const text = await readExecutionGateAssignmentsText(path, 'provenance', { runRoot })
  let provenance
  try {
    provenance = JSON.parse(text)
  } catch (error) {
    throw executionGateAssignmentsIntegrityError('provenance has invalid JSON', `${basename(path)} (${error.message})`)
  }
  const basenameValid = nonEmpty(provenance?.source_basename)
    && basename(provenance.source_basename) === provenance.source_basename
  if (!isObject(provenance) || provenance.schema_version !== PROVENANCE_SCHEMA_VERSION
    || !basenameValid || !/^[0-9a-f]{64}$/.test(provenance.sha256 ?? '')) {
    throw executionGateAssignmentsIntegrityError('provenance is schema invalid', basename(path))
  }
  return provenance
}

async function pairState(paths) {
  const [canonicalExists, provenanceExists] = await Promise.all([
    executionGateAssignmentsEntryExists(paths.canonicalPath),
    executionGateAssignmentsEntryExists(paths.provenancePath),
  ])
  if (canonicalExists && provenanceExists) return 'published'
  if (provenanceExists) return 'provenance-only'
  if (canonicalExists) return 'canonical-only'
  return 'absent'
}

async function readPublishedPair(paths) {
  const provenance = await readProvenance(paths.provenancePath, paths.runRoot)
  const canonical = await readValidatedExecutionGateAssignments(
    paths.canonicalPath, 'canonical file', { runRoot: paths.runRoot },
  )
  if (canonical.digest !== provenance.sha256) {
    throw executionGateAssignmentsIntegrityError(
      'canonical digest changed', `${basename(paths.canonicalPath)} no longer matches its provenance`,
    )
  }
  return { ...canonical, provenance, ...paths }
}

function partialPublicationError(state) {
  if (state === 'provenance-only') {
    return executionGateAssignmentsError(
      'publication is partial',
      'provenance exists without its canonical commit marker; resume with the same --execution-gate-assignments-file source',
    )
  }
  return executionGateAssignmentsIntegrityError(
    'publication is partial', 'canonical commit marker exists without provenance and will not be overwritten',
  )
}

export async function loadExecutionGateAssignments({ runDir, featureId } = {}) {
  const paths = resolveExecutionGateAssignmentPaths(runDir, featureId)
  const state = await pairState(paths)
  if (state === 'absent') return { document: {}, digest: null, missing: true, ...paths }
  if (state !== 'published') throw partialPublicationError(state)
  return readPublishedPair(paths)
}

async function publishPair(paths, source) {
  await assertExecutionGateAssignmentsWriteContext(paths)
  const provenance = canonicalExecutionGateAssignments(buildProvenance(source))
  const canonical = canonicalExecutionGateAssignments(source.document)
  try {
    await writeFileAtomicExclusive(paths.provenancePath, provenance)
    await writeFileAtomicExclusive(paths.canonicalPath, canonical)
  } catch (error) {
    const detail = error?.code === 'EEXIST'
      ? 'a concurrent publication exists; resume with the same validated source to recover a provenance-only partial'
      : `${error?.message ?? 'write failed'}; resume with the same validated source if provenance was published`
    throw executionGateAssignmentsError('create-only publication refused', detail)
  }
  return { ...paths, digest: source.digest, reused: false }
}

async function recoverProvenanceOnly(paths, source) {
  const provenance = await readProvenance(paths.provenancePath, paths.runRoot)
  if (provenance.sha256 !== source.digest) {
    throw executionGateAssignmentsError(
      'digest changed', 'the validated source does not match the partial publication provenance',
      RECOVERY_SOURCE_CONFLICT_REMEDY,
    )
  }
  try {
    await assertExecutionGateAssignmentsWriteContext(paths)
    await writeFileAtomicExclusive(paths.canonicalPath, canonicalExecutionGateAssignments(source.document))
  } catch (error) {
    throw executionGateAssignmentsError(
      'partial publication recovery refused', error?.message ?? 'canonical commit marker already exists',
    )
  }
  return { ...paths, digest: source.digest, recovered: true, reused: false }
}

async function ingestValidatedSource(paths, source) {
  const state = await pairState(paths)
  if (state === 'published') {
    const canonical = await readPublishedPair(paths)
    if (source.digest !== canonical.digest) {
      throw executionGateAssignmentsError(
        'digest changed', 'the validated source does not match the healthy immutable run-local assignment',
        SOURCE_CONFLICT_REMEDY,
      )
    }
    return { ...paths, digest: canonical.digest, reused: true }
  }
  if (state === 'provenance-only') return recoverProvenanceOnly(paths, source)
  if (state === 'canonical-only') throw partialPublicationError(state)
  return publishPair(paths, source)
}

export async function ingestExecutionGateAssignments({ sourcePath, runDir, featureId } = {}) {
  const paths = resolveExecutionGateAssignmentPaths(runDir, featureId)
  if (nonEmpty(sourcePath)) {
    return ingestValidatedSource(paths, await validateExecutionGateAssignmentsSource(sourcePath))
  }
  const state = await pairState(paths)
  if (state === 'absent') return { skipped: true, reused: false, ...paths }
  if (state !== 'published') throw partialPublicationError(state)
  const canonical = await readPublishedPair(paths)
  return { ...paths, digest: canonical.digest, reused: true }
}

export async function ingestExecutionGateAssignmentsSnapshot({ snapshotPath, runDir, featureId } = {}) {
  const paths = resolveExecutionGateAssignmentPaths(runDir, featureId)
  return ingestValidatedSource(paths, await readExecutionGateAssignmentsSnapshot(snapshotPath))
}

async function dispatchCli(args) {
  const [command, ...rest] = args
  if (command === '--prepare-snapshot') {
    return prepareExecutionGateAssignmentsSnapshot({
      sourcePath: process.env.FQPO_EXECUTION_GATE_ASSIGNMENTS_FILE, snapshotPath: rest[0],
    })
  }
  if (command === '--ingest-snapshot') {
    return ingestExecutionGateAssignmentsSnapshot({ featureId: rest[0], runDir: rest[1], snapshotPath: rest[2] })
  }
  return ingestExecutionGateAssignments({ featureId: command, runDir: rest[0] })
}

async function main() {
  try {
    await dispatchCli(process.argv.slice(2))
  } catch (error) {
    console.error(`Error: ${error.message}`)
    process.exitCode = 1
  }
}

const invokedPath = process.argv[1] ? pathToFileURL(resolve(process.argv[1])).href : ''
if (invokedPath === import.meta.url) await main()
