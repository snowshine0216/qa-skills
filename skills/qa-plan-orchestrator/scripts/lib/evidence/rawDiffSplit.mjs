// PURE: how a captured raw patch is cut into files on disk, and the index that
// maps each piece back to the change and the traceability row it came from.
//
// NOTHING IS EVER TRUNCATED. That is the whole point of this module, and it is
// the reason the cut is a pure function over the patch text rather than a
// `slice(0, N)` at the write site: a truncated diff reads exactly like a
// complete one — same header, same first hunks — and the reader has no way to
// tell that the hunk which actually explains the regression was dropped. The
// 45 KB `github_diff_<KEY>.md` in the 2026-07-28 BCIN-8194 pilot was prose, so
// nothing downstream could re-read a single real hunk; capturing patches and
// then silently cropping them would be a worse version of the same failure,
// because it would LOOK like the fix landed.
//
// Three cuts, in this order of preference:
//
//   file_boundary  each part stays a self-contained, individually appliable
//                  patch. The normal case: a 50 MB PR is 50 MB because it
//                  touches many files, not because one file's diff is enormous.
//
//   hunk_boundary  only when a SINGLE file's diff alone exceeds the limit and
//                  no file boundary exists inside it. Still readable and
//                  greppable, no longer independently appliable — so the index
//                  marks it `appliable: false` and the reader is told, rather
//                  than finding out when `git apply` fails.
//
//   none           a single file+hunk that is itself over the limit (a
//                  generated file, a vendored blob) is written WHOLE and over
//                  the threshold. Splitting mid-hunk would corrupt the diff,
//                  and a corrupt patch is worse than a large one.
import { Buffer } from 'node:buffer'

/** 2 MB. Large enough that the normal PR is one part; small enough to open. */
export const RAW_DIFF_PART_LIMIT_BYTES = 2 * 1024 * 1024

const byteLength = (text) => Buffer.byteLength(text, 'utf8')

// Split on a boundary marker while KEEPING the marker at the head of each
// chunk, and keeping every byte: the pieces concatenate back to the input
// exactly. `String.split` would drop the delimiter and a rejoin would have to
// re-invent it, which is how a trailing newline gets lost.
function splitKeepingHeads(text, marker) {
  const indices = []
  for (let at = text.indexOf(marker); at !== -1; at = text.indexOf(marker, at + 1)) {
    // Only a marker at the start of a line is a boundary — `@@` inside a
    // context line is content, not a hunk header.
    if (at === 0 || text[at - 1] === '\n') indices.push(at)
  }
  if (indices.length === 0) return [text]
  const starts = indices[0] === 0 ? indices : [0, ...indices]
  return starts.map((start, i) => text.slice(start, starts[i + 1] ?? text.length))
}

const part = (text, index, split, appliable, oversize, reason) => ({
  index,
  text,
  bytes: byteLength(text),
  split,
  appliable,
  oversize,
  reason,
})

const FILE_REASON = 'cut at a file boundary: this part is a self-contained, individually appliable patch'
const HUNK_REASON = 'cut at a hunk boundary: this file\'s own diff exceeds the part limit and has no file boundary inside it, so the part is readable but not independently appliable'
const OVERSIZE_REASON = 'written whole and over the part limit: a single file+hunk this large cannot be cut without corrupting the diff'

// Greedy pack: append chunks to the open part while they fit. A chunk that is
// itself over the limit becomes its own part, over the threshold and marked —
// the alternative would be a mid-chunk cut, which is the corruption this module
// exists to refuse.
function packChunks(chunks, maxBytes, split, appliable, baseReason) {
  const parts = []
  let open = ''
  const flush = () => {
    if (open === '') return
    const oversize = byteLength(open) > maxBytes
    parts.push(part(open, parts.length + 1, split, appliable, oversize, oversize ? OVERSIZE_REASON : baseReason))
    open = ''
  }
  for (const chunk of chunks) {
    if (open !== '' && byteLength(open) + byteLength(chunk) > maxBytes) flush()
    open += chunk
    if (byteLength(open) > maxBytes) flush()
  }
  flush()
  return parts
}

// One file's diff, cut at `@@` boundaries.
//
// The file header — everything before the first hunk — is merged INTO the first
// hunk rather than packed as a chunk of its own. Left separate it becomes its
// own part whenever header + first hunk overflow, and a header-with-no-hunk
// ".part01.patch" is a file that tells the reader nothing and applies to
// nothing. Merged, the first part still names its file and the single-hunk case
// collapses to one chunk, which is what makes an oversize lone hunk come out
// whole instead of split off from its own header.
function splitOneFile(text, maxBytes) {
  const pieces = splitKeepingHeads(text, '@@ ')
  const hunks = pieces.length > 1 && !pieces[0].startsWith('@@ ')
    ? [pieces[0] + pieces[1], ...pieces.slice(2)]
    : pieces
  if (hunks.length <= 1) {
    return [part(text, 1, 'none', true, true, OVERSIZE_REASON)]
  }
  const packed = packChunks(hunks, maxBytes, 'hunk_boundary', false, HUNK_REASON)
  return packed.length <= 1
    ? [part(text, 1, 'none', true, true, OVERSIZE_REASON)]
    : packed
}

// Re-number a concatenation of per-file part lists into one flat, 1-based run.
const renumber = (parts) => parts.map((entry, i) => ({ ...entry, index: i + 1 }))

/**
 * Pure: cut `patch` into parts that never exceed `maxBytes` unless cutting
 * further would corrupt the diff.
 *
 * The contract callers depend on: `parts.map(p => p.text).join('')` is
 * byte-identical to the input, always, for every input.
 *
 * @returns {Array<{index, text, bytes, split, appliable, oversize, reason}>}
 */
export function splitPatch(patch, { maxBytes = RAW_DIFF_PART_LIMIT_BYTES } = {}) {
  const text = typeof patch === 'string' ? patch : ''
  if (byteLength(text) <= maxBytes) {
    return [part(text, 1, 'none', true, false, undefined)]
  }

  const files = splitKeepingHeads(text, 'diff --git ')
  if (files.length <= 1) return renumber(splitOneFile(text, maxBytes))

  const packed = packChunks(files, maxBytes, 'file_boundary', true, FILE_REASON)
  // An oversize file_boundary part is one file whose own diff blew the limit —
  // that is precisely the case hunk splitting exists for, so re-cut it.
  const expanded = packed.flatMap((entry) => (entry.oversize ? splitOneFile(entry.text, maxBytes) : [entry]))
  return renumber(expanded.length <= 1 ? [part(text, 1, 'none', true, true, OVERSIZE_REASON)] : expanded)
}

const partFileName = (changeId, index, total) =>
  (total === 1 ? `${changeId}.patch` : `${changeId}.part${String(index).padStart(2, '0')}.patch`)

/**
 * Pure: one index row per patch file on disk.
 *
 * `total_bytes` is repeated on every row of a change on purpose — it is what
 * lets a reader verify a reassembly without first finding all the siblings.
 *
 * @param {Array<{change: {changeId, source, url, traceabilityRow}, parts: Array}>} captures
 */
export function buildRawDiffIndexRows(captures) {
  return (captures ?? []).flatMap(({ change, parts }) => {
    const list = parts ?? []
    const total = list.reduce((sum, entry) => sum + entry.bytes, 0)
    return list.map((entry) => ({
      change_id: change?.changeId ?? '',
      source: change?.source ?? '',
      url: change?.url ?? '',
      file: partFileName(change?.changeId ?? 'change', entry.index, list.length),
      part: entry.index,
      parts: list.length,
      bytes: entry.bytes,
      total_bytes: total,
      split: entry.split,
      appliable: entry.appliable,
      oversize: entry.oversize,
      reason: entry.reason ?? '',
      traceability_row: change?.traceabilityRow ?? change?.changeId ?? '',
    }))
  })
}

const INDEX_HEADER = '| change_id | source | file | part | parts | bytes | total_bytes | split | appliable | oversize | traceability_row |'
const INDEX_RULE = '| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |'

/** Pure: the `index.md` an operator reads to get from a change to its patch. */
export function renderRawDiffIndex(featureId, rows) {
  const head = `# Raw Diff Index: ${featureId}\n\nEvery captured change, its patch file(s) on disk, and the traceability row it backs.\nA multi-part change reassembles by concatenating its parts in \`part\` order — no part is ever truncated.\n`
  if (!rows || rows.length === 0) {
    return `${head}\n_no raw diffs captured_\n`
  }
  const body = rows.map((row) => `| ${row.change_id} | ${row.source} | ${row.file} | ${row.part} | ${row.parts} | ${row.bytes} | ${row.total_bytes} | ${row.split} | ${row.appliable} | ${row.oversize} | ${row.traceability_row} |`)
  return `${head}\n${INDEX_HEADER}\n${INDEX_RULE}\n${body.join('\n')}\n`
}
