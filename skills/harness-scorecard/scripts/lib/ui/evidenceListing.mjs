// Folder listing behind the evidence bundle (SPEC-data-accuracy §4.7). I/O boundary: lists one
// feature's plan folder (output/qa-test-plan/<KEY>) and run folders (output/qa-test-run/<KEY>[-slug]
// plus folders the ledger names) and reads headings, frozen-draft provenance and session receipts.
// Bounded: only that feature's folders, fixed depth, capped reads, every symlinked entry is skipped,
// and every folder read (fixed-name ones included: runs, receipts, findings/issues, audit/cases,
// evidence, work, plan cases) must resolve inside its root's real path, so nothing outside the two
// roots is ever listed. Missing folders give empty lists.
import { closeSync, constants, fstatSync, openSync, readSync, readdirSync, realpathSync } from 'node:fs'
import { join, sep } from 'node:path'
import { featureFolderKey } from '../../../../../lib/qa-plans/featureFolder.mjs'
import { isSafeSessionId } from '../readers/usage/values.mjs'

export const KEY = /^[A-Z][A-Z0-9_]*-\d+$/
const SAFE_NAME = /^[A-Za-z0-9][A-Za-z0-9._ -]*$/
export const IMAGE = /\.(png|jpe?g|webp)$/i
// Same rule as ISSUE_FILE in readers/skills/runIssueFiles.mjs (not exported there): I-<n>.md and
// I-<n>-<slug>.md. The id is the I-<n> prefix.
const ISSUE_FILE = /^I-\d+(?:[-.][^/]*)?\.md$/
export const HEAD_BYTES = 8 * 1024
const JSON_BYTES = 64 * 1024
const TEXT_BYTES = 2 * 1024 * 1024
const OPEN_FLAGS = constants.O_RDONLY | (constants.O_NOFOLLOW ?? 0) | (constants.O_NONBLOCK ?? 0)
const EMPTY_PLAN = Object.freeze({ folder: null, planFile: null, frozen: null, caseFiles: [], cases: [], receipts: [], briefing: null, caseText: null })
const CASE_ID = /^(?:TC-[\w-]+|T\d+)$/
const BLOCK_CHARS = 4000
const CUT = '… (cut; open the file for the rest)'

// --- pure parsers --------------------------------------------------------------------------
const CASE_LINE = /^(?:#+\s*|-\s+)(TC-\d+)\b[:\s]*(.*)$/
const cleanCaseTitle = (raw) => raw.replace(/^\s*\[P\d\]\s*/i, '').replace(/^★\s*/, '').replace(/\s*\([^()]*\)\s*$/, '').trim()

// Plan text → [{ tc, title }], first line per case id wins.
export const caseTitlesOf = (text) => String(text ?? '').split('\n')
  .map((line) => CASE_LINE.exec(line)).filter(Boolean)
  .map((m) => ({ tc: m[1], title: cleanCaseTitle(m[2]) }))
  .filter((c, i, all) => all.findIndex((o) => o.tc === c.tc) === i)

export const headingTitle = (text, id) => {
  const heading = /^#\s+(.+?)\s*$/m.exec(String(text ?? ''))?.[1]
  return heading ? heading.replace(new RegExp(`^${id}\\s*[:—–]\\s*`), '') : null
}

// SPEC-data-accuracy §4.9: one case's text, from its own case line (a heading or a bullet whose first
// token is the id) to the next case line or heading; trailing blank lines dropped; capped.
const STARTS_CASE = /^\s*(?:#+\s*|[-*]\s+)(TC-[\w-]+|T\d+)(?=[\s:\]]|$)/
const isHeading = (line) => /^#+\s/.test(line)
const cap = (text) => (text.length <= BLOCK_CHARS ? text : `${text.slice(0, BLOCK_CHARS - CUT.length - 1)}\n${CUT}`)

export const caseBlockOf = (text, id) => {
  const lines = String(text ?? '').replace(/\r\n?/g, '\n').split('\n')
  const start = lines.findIndex((line) => STARTS_CASE.exec(line)?.[1] === id)
  if (start < 0) return null
  const rest = lines.slice(start + 1)
  const end = rest.findIndex((line) => isHeading(line) || STARTS_CASE.test(line))
  const block = [lines[start], ...(end < 0 ? rest : rest.slice(0, end))].join('\n').replace(/\s+$/, '')
  return cap(block)
}

// A case audit's verdict from its first Result or Status line (§4.9): pass, fail, blocked, partial,
// not run, else 'other'; null when there is no such line.
const RESULT_LINE = /^[-*\s]*\**(?:Result|Status)\b[^:\n]*:\**\s*(.+)$/im
const VERDICTS = Object.freeze([
  ['not run', 'not run'], ['not started', 'not run'], ['skipped', 'not run'], ['pass', 'pass'], ['fail', 'fail'],
  ['blocked', 'blocked'], ['unreachable', 'blocked'], ['partial', 'partial'],
])
export const caseResultOf = (text) => {
  const line = RESULT_LINE.exec(String(text ?? ''))?.[1]
  if (!line) return null
  const value = line.replace(/\*/g, '').trim().toLowerCase()
  return VERDICTS.find(([word]) => value.startsWith(word))?.[1] ?? 'other'
}

const plain = (v) => (typeof v === 'string' && v.length <= 128 && !/[\u0000-\u001f\u007f]/.test(v) ? v : null)

// --- bounded reads -------------------------------------------------------------------------
const realOr = (abs) => { try { return realpathSync(abs) } catch { return null } }
const insideReal = (rootReal, real) => real === rootReal || real.startsWith(rootReal + sep)
const byName = (a, b) => a.localeCompare(b, 'en', { numeric: true })
// Dirents never follow symlinks: a symlinked file or folder is neither isFile() nor isDirectory().
const direntsOf = (abs) => { try { return readdirSync(abs, { withFileTypes: true }).filter((e) => SAFE_NAME.test(e.name)) } catch { return [] } }

// The folder reader for one root (output/qa-test-run, output/qa-test-plan or output/defect-verify): a folder whose real
// path is outside the root's real path reads as empty, so a symlinked folder is never followed out.
export const folderReader = (rootAbs) => {
  const rootReal = realOr(rootAbs)
  const entries = (abs) => {
    const real = rootReal && realOr(abs)
    return real && insideReal(rootReal, real) ? direntsOf(abs) : []
  }
  return Object.freeze({
    filesIn: (abs, pattern) => entries(abs).filter((e) => e.isFile() && pattern.test(e.name)).map((e) => e.name).sort(byName),
    dirsIn: (abs) => entries(abs).filter((e) => e.isDirectory()).map((e) => e.name).sort(byName),
    hasFile: (abs, name) => entries(abs).some((e) => e.isFile() && e.name === name),
  })
}

// Allocates no more than the file's size (fstat), up to the cap.
export const readCapped = (abs, cap) => {
  try {
    const fd = openSync(abs, OPEN_FLAGS)
    try {
      const stats = fstatSync(fd)
      if (!stats.isFile()) return ''
      const size = Math.min(cap, stats.size)
      const buffer = Buffer.alloc(size)
      return buffer.subarray(0, readSync(fd, buffer, 0, size, 0)).toString('utf8')
    } finally { closeSync(fd) }
  } catch { return '' }
}
const readJson = (abs) => { try { return JSON.parse(readCapped(abs, JSON_BYTES)) } catch { return null } }

// --- sections ------------------------------------------------------------------------------
export const receiptsIn = (r, abs, rel) => r.filesIn(join(abs, 'receipts'), /^session-.+\.json$/).map((name) => {
  const json = readJson(join(abs, 'receipts', name))
  return {
    file: `${rel}/receipts/${name}`, runtime: plain(json?.runtime), sessionId: isSafeSessionId(json?.sessionId) ? json.sessionId : null,
    startedAt: plain(json?.startedAt), endedAt: plain(json?.endedAt),
  }
})

const headed = (r, abs, rel, dir, pattern, idField) => r.filesIn(join(abs, dir), pattern).map((name) => {
  const id = /^[A-Z]+-\d+/.exec(name)[0]
  return { [idField]: id, title: headingTitle(readCapped(join(abs, dir, name), HEAD_BYTES), id), file: `${rel}/${dir}/${name}` }
})

const caseAuditsIn = (r, abs, rel) => r.filesIn(join(abs, 'audit', 'cases'), /^TC-\d+\.md$/).map((name) => {
  const tc = name.replace(/\.md$/, '')
  const head = readCapped(join(abs, 'audit', 'cases', name), HEAD_BYTES)
  return { tc, title: headingTitle(head, tc), file: `${rel}/audit/cases/${name}`, result: caseResultOf(head) }
})

const evidenceIn = (r, abs, rel) => {
  const dir = join(abs, 'evidence')
  const top = r.filesIn(dir, IMAGE).map((n) => `${rel}/evidence/${n}`)
  const nested = r.dirsIn(dir).flatMap((d) => r.filesIn(join(dir, d), IMAGE).map((n) => `${rel}/evidence/${d}/${n}`))
  return [...top, ...nested]
}

const runEntry = (r, outputDir, folder, run) => {
  const rel = `qa-test-run/${folder}/runs/${run}`
  const abs = join(outputDir, rel)
  return {
    folder, run, ref: rel, hasResults: r.hasFile(abs, 'test-results.md'),
    issues: headed(r, abs, rel, 'findings/issues', ISSUE_FILE, 'id'),
    excluded: headed(r, abs, rel, 'findings/excluded', /^X-\d+\.md$/, 'id'),
    issueAudits: r.filesIn(join(abs, 'audit'), /^I-\d+\.md$/).map((n) => ({ id: n.replace(/\.md$/, ''), file: `${rel}/audit/${n}` })),
    caseAudits: caseAuditsIn(r, abs, rel),
    evidence: evidenceIn(r, abs, rel), receipts: receiptsIn(r, abs, rel),
    laneBrief: r.hasFile(join(abs, 'work'), 'lane-brief.md') ? `${rel}/work/lane-brief.md` : null,
  }
}

const runsOf = (outputDir, featureKey, named) => {
  const root = join(outputDir, 'qa-test-run')
  const r = folderReader(root)
  const folders = [...new Set(r.dirsIn(root).filter((name) => featureFolderKey(name) === featureKey || named.includes(name)))].sort()
  return folders.flatMap((folder) => r.dirsIn(join(root, folder, 'runs')).map((run) => runEntry(r, outputDir, folder, run)))
}

const provenanceOf = (abs) => {
  const json = readJson(join(abs, 'draft.frozen.json'))
  return { kind: plain(json?.provenance?.kind) ?? (json ? 'frozen at approval' : null), source: plain(json?.source), frozenAt: plain(json?.frozenAt) }
}

const casesFrom = (abs, rel, files) => files.flatMap((f) => caseTitlesOf(readCapped(join(abs, f.slice(rel.length + 1)), TEXT_BYTES)).map((c) => ({ ...c, file: f })))

// The case in the frozen draft and in the approved plan (case files first, then test-plan.md).
const firstBlock = (abs, rel, files, id) => files.reduce((found, f) => found
  ?? ((excerpt) => (excerpt ? { file: f, excerpt } : null))(caseBlockOf(readCapped(join(abs, f.slice(rel.length + 1)), TEXT_BYTES), id)), null)

const caseTextOf = (r, abs, rel, frozen, caseNames, caseId) => {
  if (typeof caseId !== 'string' || !CASE_ID.test(caseId)) return null
  const approvedFiles = [...caseNames, ...(r.hasFile(abs, 'test-plan.md') ? [`${rel}/test-plan.md`] : [])]
  return { draft: frozen ? firstBlock(abs, rel, [frozen.path], caseId) : null, approved: firstBlock(abs, rel, approvedFiles, caseId) }
}

const planOf = (outputDir, folder, caseId) => {
  const root = join(outputDir, 'qa-test-plan')
  const r = folderReader(root)
  if (!r.dirsIn(root).includes(folder)) return EMPTY_PLAN
  const rel = `qa-test-plan/${folder}`
  const abs = join(outputDir, rel)
  const frozen = r.hasFile(abs, 'draft.frozen.md') ? { path: `${rel}/draft.frozen.md`, provenance: provenanceOf(abs) } : null
  const caseNames = r.filesIn(join(abs, 'cases'), /\.md$/).map((n) => `${rel}/cases/${n}`)
  const caseFiles = caseNames.length ? caseNames : (r.hasFile(abs, 'test-plan.md') ? [`${rel}/test-plan.md`] : [])
  return {
    folder: rel, planFile: r.hasFile(abs, 'test-plan.md') ? `${rel}/test-plan.md` : null, frozen, caseFiles, cases: casesFrom(abs, rel, frozen ? [frozen.path] : caseFiles), receipts: receiptsIn(r, abs, rel),
    briefing: r.hasFile(abs, 'briefing.md') ? `${rel}/briefing.md` : null, caseText: caseTextOf(r, abs, rel, frozen, caseNames, caseId),
  }
}

const safeFolder = (n) => typeof n === 'string' && SAFE_NAME.test(n) && !n.includes('..')

// → { featureKey, plan, runs } for evidenceBundle; runFolders: folder names from the ledger rows;
// caseId (a plan scenario's case): adds plan.caseText, that case's text in the draft and the plan;
// planFolder (a plan row's or plan case's own folder, e.g. BCIN-1140-web): the plan folder to list
// instead of the feature key's (SPEC-unit-details §2.7). An unsafe name lists no plan.
export const listEvidence = ({ outputDir, featureKey, runFolders = [], caseId = null, planFolder = null }) => {
  if (typeof featureKey !== 'string' || !KEY.test(featureKey)) return { featureKey: null, plan: EMPTY_PLAN, runs: [] }
  const named = runFolders.filter(safeFolder)
  const folder = planFolder === null ? featureKey : planFolder
  const plan = safeFolder(folder) ? planOf(outputDir, folder, caseId) : EMPTY_PLAN
  return { featureKey, plan, runs: runsOf(outputDir, featureKey, named) }
}
