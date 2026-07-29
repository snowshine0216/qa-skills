// The annotation store — the I/O edge. Append-only JSONL, one file per run,
// under `<mainRoot>/output/.annotations/<skill>/<feature>/<runId>.jsonl`.
//
// OUTSIDE THE RUN DIRECTORY, deliberately. A run directory is the evidence: the
// completeness gate reads it, `x-artifact-sha256` is checked against it, the
// report's staleness is measured by comparing its mtimes, and the artifact
// panel now walks it and counts what it finds. A viewer that wrote a file into
// the thing it observes would change every one of those answers by being used —
// the run would gain a file nothing produced, the walk would report it, and the
// report would go stale because the directory was touched.
//
// A separate tree also means annotations survive `prune`, which removes run
// directories: the note explaining why a run was worth deleting should outlive
// the run.
//
// APPEND-ONLY, and the same partial-line guard writer.mjs uses. A crash
// mid-append leaves a line with no terminating newline, and the next O_APPEND
// write would glue a good record onto it — losing two records where the crash
// cost one.
import { appendFileSync, existsSync, mkdirSync, openSync, readFileSync, readSync, statSync, closeSync } from 'node:fs'
import { randomUUID } from 'node:crypto'
import { dirname, join, resolve, sep } from 'node:path'
import { isSafeSegment } from './layout.mjs'
import { validateAnnotation } from './annotations.mjs'

export const ANNOTATIONS_DIRNAME = '.annotations'

/** The annotations root for a checkout. Sibling of the skill directories under output/. */
export const annotationsRootFor = (mainRoot) => join(mainRoot, 'output', ANNOTATIONS_DIRNAME)

/**
 * The file one run's annotations live in, or **null** when any coordinate is
 * not a safe segment.
 *
 * Null rather than a thrown error or a sanitized path: a caller that receives a
 * path can write, and silently repairing `../../etc` into something writable is
 * how a traversal becomes a successful write. The caller answers 403.
 */
export function annotationFileFor(mainRoot, skill, feature, runId) {
  if (![skill, feature, runId].every(isSafeSegment)) return null
  const root = annotationsRootFor(mainRoot)
  const candidate = join(root, skill, feature, `${runId}.jsonl`)
  // Belt and braces: isSafeSegment already refuses separators and `..`, and this
  // catches anything a future change to it would let through. Two independent
  // checks on the only write path in the tool is the right number.
  const real = resolve(candidate)
  return real === root || real.startsWith(resolve(root) + sep) ? real : null
}

function needsLeadingNewline(path) {
  let fd
  try {
    const { size } = statSync(path)
    if (size === 0) return false
    fd = openSync(path, 'r')
    const tail = Buffer.alloc(1)
    readSync(fd, tail, 0, 1, size - 1)
    return tail[0] !== 0x0a
  } catch {
    return false
  } finally {
    if (fd !== undefined) closeSync(fd)
  }
}

/**
 * Effect: append one annotation. Returns `{ written, errors }`; never throws.
 *
 * Validated BEFORE the write, like the trace writer: an invalid record admitted
 * to an append-only file is there forever, and every later reader has to cope
 * with it.
 */
export function appendAnnotation(mainRoot, record) {
  const errors = validateAnnotation(record)
  if (errors.length > 0) return { written: false, errors }

  const { skill, feature, run_id: runId } = record.target
  const path = annotationFileFor(mainRoot, skill, feature, runId)
  if (!path) return { written: false, errors: [`${skill}/${feature}/${runId} is not a safe run coordinate`] }

  try {
    mkdirSync(dirname(path), { recursive: true })
    const prefix = needsLeadingNewline(path) ? '\n' : ''
    appendFileSync(path, `${prefix}${JSON.stringify(record)}\n`, 'utf8')
    return { written: true, errors: [], path }
  } catch (error) {
    return { written: false, errors: [`${error.code ?? 'EIO'}: ${error.message}`] }
  }
}

/**
 * Effect: every annotation record for one run, in file order. Never throws.
 *
 * Unparsable lines are COUNTED, not silently skipped. A store whose reader
 * quietly drops what it cannot parse reports fewer annotations than were
 * written and gives no hint that it did — the same silent-absence failure the
 * rest of this subsystem exists to remove.
 */
export function readAnnotations(mainRoot, skill, feature, runId) {
  const path = annotationFileFor(mainRoot, skill, feature, runId)
  if (!path) return { records: [], unparsable_lines: 0, error: 'unsafe run coordinate' }
  if (!existsSync(path)) return { records: [], unparsable_lines: 0, error: null }

  let text
  try {
    text = readFileSync(path, 'utf8')
  } catch (error) {
    return { records: [], unparsable_lines: 0, error: `${error.code ?? 'EIO'}: ${error.message}` }
  }

  const records = []
  let unparsable = 0
  for (const line of text.split('\n')) {
    if (!line.trim()) continue
    try {
      records.push(JSON.parse(line))
    } catch {
      unparsable += 1
    }
  }
  return { records, unparsable_lines: unparsable, error: null, path }
}

/** A fresh annotation id. At the edge, because the pure model may not read a random source. */
export const newAnnotationId = () => randomUUID()
