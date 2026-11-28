// Session stamps under the primary checkout's output/ (SPEC-stage-2-receipts §4.1).
// `parseStamp` is pure; `readStamps` walks the skill folders (the four skills, plus defect-verify:
// strategy-test sessions stamp output/defect-verify/<KEY>/<run>/receipts/, SPEC-unit-details §2.3, plus
// automation-review/<profile>/<run>/receipts/ with skill automation-review, -hand or -file, and its
// fix folders <run>/handoff/fix/<slug>/receipts/ with automation-review-fix or qa-wdio-fix-jobs)
// (bounded depth, no symlinks) and reads each `receipts/session-*.json` (and a bot's
// `receipts/evidence.json`, evidence.mjs, except under defect-verify where the bots are retired)
// through the size-capped candidate reader.
// Only plain values pass: a runtime or session id outside [A-Za-z0-9._-]{1,128}, or a time that is
// not strict ISO-8601 UTC (e.g. 2026-10-27T03:00:00.000Z), quarantines the whole stamp as
// STAMP_INVALID (detail SESSION_ID / RUNTIME / TIME) rather than nulling the field, so no free
// text from a stamp reaches the ledger and a stamp with a bad field never counts half-read.
import { lstatSync, readdirSync } from 'node:fs'
import { join } from 'node:path'
import { readCandidate } from '../shared/files.mjs'
import { EVIDENCE_FILE, evidenceDetail, evidenceStamp } from './evidence.mjs'
import { isIsoUtc, isSafeSessionId } from './values.mjs'

export const STAMP_SKILLS = Object.freeze(['qa-wdio-fix-jobs', 'qa-wdio-author', 'qa-test-plan', 'qa-test-run', 'defect-verify'])
// Output folders whose stamps carry another skill name too: an automation-review run folder is
// stamped by its review, hand and file stages (T21, D5), and its fix folders handoff/fix/<slug>/ by
// automation-review-fix and qa-wdio-fix-jobs in --case mode (SPEC-verify-areview-cost §4.3); a
// defect-verify run folder migrated from the old rtt-verify folder keeps stamps that still say
// "skill": "rtt-verify" (the migration moves files only).
const FOLDER_SKILLS = Object.freeze({
  'automation-review': Object.freeze(['automation-review', 'automation-review-hand', 'automation-review-file', 'automation-review-fix', 'qa-wdio-fix-jobs']),
  'defect-verify': Object.freeze(['defect-verify', 'rtt-verify']),
})
// Skills of an automation-review fix folder: they stamp nothing else there, and nothing else stamps it.
const FIX_SKILLS = Object.freeze(['automation-review-fix', 'qa-wdio-fix-jobs'])
const FIX_RUN_DIR = /^automation-review\/[^/]+\/[^/]+\/handoff\/fix\/[^/]+$/
const STAMP_FOLDERS = Object.freeze([...new Set([...STAMP_SKILLS, ...Object.keys(FOLDER_SKILLS)])])
// A skill name written before its rename → the current name, so every reader sees one skill per run.
// Exported for the ledger consumers: session rows stored before the rename keep the old name.
export const RENAMED_SKILLS = Object.freeze({ 'rtt-verify': 'defect-verify' })
export const currentSkill = (skill) => RENAMED_SKILLS[skill] ?? skill
const skillsOfFolder = (folder) => FOLDER_SKILLS[folder] ?? [folder]
// The run a stamp belongs to: its current skill name, except that a qa-wdio-fix-jobs --case stamp in
// an automation-review fix folder is that automation-review fix (one fix is one run, §4.3).
export const runSkillOf = (skill, runDir) =>
  (skill === 'qa-wdio-fix-jobs' && FIX_RUN_DIR.test(runDir ?? '') ? 'automation-review-fix' : currentSkill(skill))
const SCHEMA = 1
const MAX_DEPTH = 6
const MAX_BYTES = 64 * 1024
const STAMP_FILE = /^(session-.+|evidence)\.json$/
const SKIP_DIRS = new Set(['node_modules', '.git'])

const isPlainObject = (v) => v !== null && typeof v === 'object' && !Array.isArray(v)
const isSafe = isSafeSessionId
const isTime = (v) => v === null || isIsoUtc(v)
const validSessionId = ({ runtime, sessionId }) => (runtime === 'unknown' ? sessionId === null || isSafe(sessionId) : isSafe(sessionId))

// Under automation-review/ a fix skill stamps only a fix folder, and only a fix skill stamps one.
const fitsFolder = (skill, runDir) => {
  if (!skillsOfFolder(runDir.split('/')[0]).includes(skill)) return false
  if (!runDir.startsWith('automation-review/')) return true
  return FIX_SKILLS.includes(skill) === FIX_RUN_DIR.test(runDir)
}

// Checks shared by stamps and bot evidence files; runDir: the stamp's run folder under outputRoot.
const commonDetail = (value, runDir) => {
  if (!isPlainObject(value)) return 'NOT_OBJECT'
  if (value.schema !== SCHEMA) return 'SCHEMA'
  if (!STAMP_SKILLS.includes(value.skill) && !Object.values(FOLDER_SKILLS).flat().includes(value.skill)) return 'SKILL'
  return fitsFolder(value.skill, runDir) ? null : 'SKILL_FOLDER_MISMATCH'
}

// First failed check → its detail code; null when the stamp is valid.
const invalidDetail = (value, runDir) => {
  const common = commonDetail(value, runDir)
  if (common) return common
  if (!isSafe(value.runtime)) return 'RUNTIME'
  if (!validSessionId(value)) return 'SESSION_ID'
  if (!isTime(value.startedAt ?? null) || !isTime(value.endedAt ?? null)) return 'TIME'
  return null
}

// The parser message names a position, never the file's text.
const jsonErrorDetail = (error) => String(error.message).split('"')[0].replace(/[\s,]+$/, '')

const parseJson = (text) => {
  try {
    return { value: JSON.parse(text) }
  } catch (error) {
    return { error: jsonErrorDetail(error) }
  }
}

// rel: path under outputRoot, POSIX, ending in `<runDir>/receipts/session-*.json`.
export const parseStamp = ({ rel, text }) => {
  const parsed = parseJson(text)
  if (parsed.error !== undefined) return { quarantine: { ref: rel, reason: 'STAMP_UNPARSEABLE', detail: parsed.error } }
  const parts = rel.split('/')
  const isEvidence = parts.at(-1) === EVIDENCE_FILE
  const runDir = parts.slice(0, -2).join('/')
  const detail = isEvidence ? commonDetail(parsed.value, runDir) ?? evidenceDetail(parsed.value) : invalidDetail(parsed.value, runDir)
  if (detail) return { quarantine: { ref: rel, reason: 'STAMP_INVALID', detail } }
  if (isEvidence) {
    const evidence = evidenceStamp(parsed.value, runDir)
    return { stamp: { ...evidence, skill: currentSkill(evidence.skill) } }
  }
  const { skill, runtime, sessionId, startedAt = null, endedAt = null } = parsed.value
  return { stamp: { skill: currentSkill(skill), runtime, sessionId: sessionId ?? null, startedAt, endedAt, runDir } }
}

const entriesOf = (dir) => {
  try {
    return readdirSync(dir, { withFileTypes: true })
  } catch {
    return []
  }
}

// A bot's evidence.json is a fallback: a real session stamp in the same folder wins (spec §3).
// Under defect-verify only session stamps count (SPEC-unit-details §2.3).
const STAMPS_ONLY = new Set(['defect-verify'])
const stampFilesIn = (entries, segments) => {
  if (segments.at(-1) !== 'receipts') return []
  const files = entries.filter((e) => e.isFile() && !e.isSymbolicLink() && STAMP_FILE.test(e.name)).map((e) => e.name)
  const hasStamp = files.some((name) => name !== EVIDENCE_FILE)
  const dropEvidence = hasStamp || STAMPS_ONLY.has(segments[0])
  return files.filter((name) => !(dropEvidence && name === EVIDENCE_FILE)).map((name) => [...segments, name].join('/'))
}

// Paths (POSIX, relative to outputRoot) of stamp files; segments = folders from outputRoot.
const walkStamps = (outputRoot, segments, depth) => {
  const entries = entriesOf(join(outputRoot, ...segments))
  const subdirs = depth < MAX_DEPTH
    ? entries.filter((e) => e.isDirectory() && !e.isSymbolicLink() && !SKIP_DIRS.has(e.name)).map((e) => e.name).sort()
    : []
  return [...stampFilesIn(entries, segments).sort(), ...subdirs.flatMap((name) => walkStamps(outputRoot, [...segments, name], depth + 1))]
}

const readOne = (outputRoot, rel) => {
  try {
    return parseStamp({ rel, text: readCandidate(join(outputRoot, ...rel.split('/')), { maxBytes: MAX_BYTES }).text })
  } catch (error) {
    return { quarantine: { ref: rel, reason: 'STAMP_UNPARSEABLE', detail: /^CANDIDATE_/.test(error.message) ? error.message : 'UNREADABLE' } }
  }
}

const skillRoots = (outputRoot) => {
  const allowReview = lstatSync(outputRoot, { throwIfNoEntry: false })?.isDirectory()
  return entriesOf(outputRoot).filter((e) => e.isDirectory() && !e.isSymbolicLink() && STAMP_FOLDERS.includes(e.name))
    .map((e) => e.name).filter((name) => allowReview || name !== 'automation-review').sort()
}

export const readStamps = (outputRoot) => {
  const reads = skillRoots(outputRoot).flatMap((skill) => walkStamps(outputRoot, [skill], 0)).map((rel) => readOne(outputRoot, rel))
  return {
    stamps: reads.flatMap((r) => (r.stamp ? [r.stamp] : [])),
    quarantine: reads.flatMap((r) => (r.quarantine ? [r.quarantine] : [])),
  }
}
