// Pure: derive a lifecycle status for one output-folder file, given the
// sibling relative paths present in the same run (needed to detect
// round-suffix supersession). Priority order is significant — the first
// matching rule wins; see task brief for the numbered rule list.
import { basename, dirname, extname } from 'node:path'

const REJECTED_RE = /\.rejected-\d{8}_\d{6}Z$/
const HALTED_RE = /^halt_.*\.md$/
const PRE_REFINE_RE = /_pre-refine_\d{8}_\d{6}Z/
const PRE_DECISION_RE = /_pre-decision_/
const ROUND_SUFFIX_RE = /^(.*)_r(\d+)(\..*)?$/
const ATTEMPT_PATH_RE = /^(.*\/attempts)\/(\d+)\/([^/]+)$/
const MANIFEST_RE = /-manifest\.json$/
const NA_EXACT_NAMES = new Set(['run.json', 'task.json'])

export function parseRound(relPath) {
  const attempt = relPath.match(ATTEMPT_PATH_RE)
  if (attempt) {
    const [, dir, roundDigits, filename] = attempt
    const ext = extname(filename)
    return { dir, prefix: basename(filename, ext), ext, round: Number(roundDigits) }
  }
  const match = basename(relPath).match(ROUND_SUFFIX_RE)
  if (!match) return null
  const [, prefix, roundDigits, ext = ''] = match
  return { dir: dirname(relPath), prefix, ext, round: Number(roundDigits) }
}

function isSupersededByHigherRound(relPath, allRelPaths) {
  const own = parseRound(relPath)
  if (!own) return false
  return allRelPaths.some((candidate) => {
    if (candidate === relPath) return false
    const other = parseRound(candidate)
    return (
      other !== null &&
      other.dir === own.dir &&
      other.prefix === own.prefix &&
      other.ext === own.ext &&
      other.round > own.round
    )
  })
}

export function deriveStatus(relPath, allRelPaths) {
  const name = basename(relPath)

  if (REJECTED_RE.test(name)) return 'rejected'
  if (HALTED_RE.test(name)) return 'halted'
  if (name.includes('.bak-') || PRE_REFINE_RE.test(name) || PRE_DECISION_RE.test(name)) {
    return 'superseded'
  }
  if (isSupersededByHigherRound(relPath, allRelPaths)) return 'superseded'
  if (MANIFEST_RE.test(name) || NA_EXACT_NAMES.has(name)) return 'n/a'
  return 'final'
}
