// Pure record-level transforms over a per-unit findings.jsonl. Extracted from
// atomicUnitCommit.mjs's commitUnitLocked, where parsing, warning and stamping were one
// interleaved expression and none of it was reachable from a test without a whole run dir.
import { mintFindingId, needsBackfill } from './findingId.mjs'

/**
 * Pure. Splits raw JSONL into the records that parsed and the source lines that did not.
 *
 * Blank lines are not malformed — they are ordinary trailing/separating whitespace and are
 * dropped silently. A line that parses to a falsy value (`null`, `0`, `false`, `""`) is
 * dropped as well, matching the `.filter(Boolean)` this replaces: a JSON `null` line carries
 * no record and must not reach stampFindingIds, which would spread it into `{finding_id}`.
 *
 * F9: malformed lines are RETURNED rather than warned about here, so this stays pure and the
 * caller owns the logging.
 */
export function parseFindingsLines(raw) {
  return raw.split('\n').filter((line) => line.trim()).reduce((acc, line) => {
    try {
      const record = JSON.parse(line)
      return record ? { ...acc, records: [...acc.records, record] } : acc
    } catch {
      return { ...acc, malformed: [...acc.malformed, line] }
    }
  }, { records: [], malformed: [] })
}

/**
 * Pure. Stamps the committer-assigned `finding_id` (<unit_id>:<gen>:<seq>) on every record
 * that lacks one, leaving records that already carry one untouched BY REFERENCE — which is
 * what makes `changed` an exact answer to "does this file need rewriting?" rather than a
 * deep comparison.
 *
 * `seq` is the record's index in the whole file, not its index among the unstamped ones, so
 * ids stay stable across a re-commit that only back-fills part of the file.
 */
export function stampFindingIds(records, { unitId, generation }) {
  const stamped = records.map((record, seq) =>
    needsBackfill(record) ? { ...record, finding_id: mintFindingId({ unitId, generation, seq }) } : record)
  return { stamped, changed: stamped.some((record, i) => record !== records[i]) }
}

/** Pure. Serializes records back to JSONL, newline-terminated. */
export function serializeFindingsLines(records) {
  return records.map((record) => JSON.stringify(record)).join('\n') + '\n'
}
