// Golden-oracle scoring (spec §6, CONTEXT.md "Golden oracle"). Mechanical parts
// (leaf extraction, plan size) are pure + tested here; recall + duplicate rate are
// LLM-judged (temperature 0, versioned rubric) — see buildRecallManifest below.
import { mkdir, readFile, writeFile } from 'node:fs/promises'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { parseXMindToXMindMarkFile } from '@markxmind/markxmind-core'
import { findDuplicateCandidates } from '../../../scripts/lib/scenarioOps/duplicateGate.mjs'
import { loadCalibrationReplaySets, buildCalibrationReplayManifest, scoreThreeTrialCalibration } from './calibrationReplay.mjs'
import { buildCalibrationDiagnostic } from './calibrationDiagnostic.mjs'
import { writeJsonAtomic } from '../../../../../lib/json-io.mjs'

// Task 4 extraction (design §5.2): calibration-replay manifest planning + its
// loaders moved to calibrationReplay.mjs to keep this already-large module from
// growing further. Re-exported here so existing imports/callers are unaffected.
// Task 5: scoreThreeTrialCalibration (the six-result three-trial aggregation +
// canonical-contract scorer) is re-exported the same way.
export { loadCalibrationReplaySets, buildCalibrationReplayManifest, scoreThreeTrialCalibration }

const __dirname = dirname(fileURLToPath(import.meta.url))
const RUBRIC_PATH = resolve(__dirname, '..', 'perPhase', 'graderPrompts', 'goldenOracle.md')
const GOLDENS_DIR = resolve(__dirname, '..', 'goldens')
const goldenXmindPath = (featureId) => join(GOLDENS_DIR, `${featureId}.xmind`)

// Pure: a bullet is terminal (a leaf) iff no deeper-indented bullet immediately
// follows it in document order — a same-or-shallower next bullet means it's a
// sibling or an ancestor's sibling, not a child.
function isTerminalBullet(bullet, nextBullet) {
  return !nextBullet || nextBullet.indent <= bullet.indent
}

// Pure: one fold step of the indentation-tree walk. `ancestors` is the still-open
// chain (indent strictly increasing); filtering to `indent < bullet.indent` closes
// every ancestor at or deeper than this bullet — equivalent to popping a stack, but
// via a new array (no mutation). `path` is this bullet's path-qualified key.
function foldBulletIntoLeaves({ ancestors, leaves }, bullet, index, bullets) {
  const openAncestors = ancestors.filter((a) => a.indent < bullet.indent)
  const parentPath = openAncestors.length ? openAncestors[openAncestors.length - 1].path : []
  const path = [...parentPath, bullet.text]
  const nextAncestors = [...openAncestors, { indent: bullet.indent, path }]
  const nextLeaves = isTerminalBullet(bullet, bullets[index + 1]) ? [...leaves, path.join(' > ')] : leaves
  return { ancestors: nextAncestors, leaves: nextLeaves }
}

// Pure: xmind leaves = TERMINAL bullets in the xmindmark textual form (the branches a
// senior QA enumerates that have no deeper-indented child bullet on a following line).
// The real converter (@markxmind/markxmind-core) emits NO '#'/'##' heading lines —
// every node, terminal or category, is a '-' bullet at some indentation depth; a
// bullet immediately followed by a MORE-indented bullet is a category/dimension GROUP
// and is excluded. Each surviving leaf is keyed by a path-qualified string
// ("Parent > … > Leaf", joined from its ancestor bullet chain) so duplicate basenames
// at different tree positions (e.g. two "Integer" metric-data-type leaves, one under
// Sort Rows and one under Sort Columns) never collide under a shared identity — the
// flat basename-only extraction previously flattened 147 bullets at ALL depths
// (category branches, URLs, and 36 duplicate strings) into one colliding leaf set.
// Converter decoration ("[S]" has-notes, "[F]" folded) is carried verbatim since the
// judge is shown the same rendered string and must echo it back byte-for-byte.
export function parseXmindLeaves(xmindMarkText) {
  const bullets = String(xmindMarkText || '').split('\n')
    .map((line) => line.match(/^(\s*)-\s+(.+)$/))
    .filter(Boolean)
    .map((m) => ({ indent: m[1].length, text: m[2].trim() }))

  const { leaves } = bullets.reduce(
    (state, bullet, index) => foldBulletIntoLeaves(state, bullet, index, bullets),
    { ancestors: [], leaves: [] },
  )
  return leaves
}

export function scorePlanSize(planMarkdown) {
  const text = String(planMarkdown || '')
  return { scenarioCount: (text.match(/<P\d+>/g) || []).length, bytes: Buffer.byteLength(text) }
}

// ── Deterministic oracle credit (item 004): pure matchers ────────────────────

// Pure (D4): lowercase, collapse every run of whitespace/hyphens to a single
// space, trim. Applied uniformly to leaf values, dimension segments, and
// dimension-id bases — exact normalized equality only, no fuzzy matching.
export function normalize(s) {
  return String(s ?? '').toLowerCase().replace(/[\s-]+/g, ' ').trim()
}

// Pure: split a path-qualified golden leaf on the literal ' > ' separator.
// value = last segment, dimSeg = immediate-parent segment (null for a
// single-segment leaf), ancestors = every segment before dimSeg,
// firstSegment = the top-level segment.
export function splitLeaf(leaf) {
  const segs = String(leaf ?? '').split(' > ')
  return {
    value: segs[segs.length - 1],
    dimSeg: segs.length >= 2 ? segs[segs.length - 2] : null,
    ancestors: segs.slice(0, Math.max(0, segs.length - 2)),
    firstSegment: segs[0],
  }
}

const AXIS_SUFFIXES = ['-rows', '-columns']

// Pure: decompose an Iterates dimension-id into { base, axis }. A trailing
// '-rows' | '-columns' (the only axes Item 001's capability-matrix `axes:`
// field emits) is the axis token; otherwise axis = null, base = the whole id.
export function decomposeDimensionId(id) {
  const raw = String(id ?? '').trim()
  const suffix = AXIS_SUFFIXES.find((s) => raw.endsWith(s))
  return suffix
    ? { base: raw.slice(0, -suffix.length), axis: suffix.slice(1) }
    : { base: raw, axis: null }
}

// The ADR-0018 byte-pinned Iterates grammar, shared by the parser and the
// finding-4 accounting so "parsed" and "rejected" can never drift apart.
const ITERATES_GRAMMAR_RE = /^\s*[-*]\s*Iterates:\s*(.+?)\s*=\s*(.+)$/

// Pure: parse the plan's `- Iterates: <dimension-id> = <value>; <value>; …`
// declaration lines (ADR 0018 grammar) into structured records. Values are
// split on ';' and trimmed; `line` is the trimmed verbatim line, used as credit
// evidence. A non-greedy id capture stops at the first ' = '.
export function parseIteratesDeclarations(planMarkdown) {
  return String(planMarkdown ?? '').split('\n')
    .map((line) => ({ line, m: line.match(ITERATES_GRAMMAR_RE) }))
    .filter(({ m }) => m)
    .map(({ line, m }) => {
      const { base, axis } = decomposeDimensionId(m[1])
      const values = m[2].split(';').map((v) => v.trim()).filter(Boolean)
      return { base, axis, values, line: line.trim() }
    })
}

// Pure (fix round 1 finding 4): account for every line that MENTIONS an
// Iterates: declaration, splitting grammar-parsed lines from rejected
// near-misses (e.g. a missing '=') so a malformed declaration is
// distinguishable from "no declarations" instead of silently crediting nothing.
export function accountIteratesLines(planMarkdown) {
  const seen = String(planMarkdown ?? '').split('\n').filter((l) => /\bIterates\s*:/.test(l))
  const rejected = seen.filter((l) => !ITERATES_GRAMMAR_RE.test(l)).map((l) => l.trim())
  return { iterates_lines_seen: seen.length, parsed: seen.length - rejected.length, rejected }
}

const ROOT_SENTINEL = '__ROOT__'

// Pure: for every path segment across all golden leaves, key by normalized
// segment and collect the set of distinct normalized FULL ANCESTOR CHAINS it
// appears under (a top-level segment's chain is a sentinel root). A name is
// BINDING iff that context set has size >= 2 — the same sub-branch repeated
// under two or more ancestor contexts at ANY depth (Rule 2, name-based,
// depth-agnostic — fix round 1 finding 2: immediate-parent-only keying missed a
// name repeated with the SAME parent under two different axis contexts, e.g.
// 'both attr and metric in col' under Sort Rows vs Sort Columns). Ranges over
// EVERY segment incl. terminal values (RD-Q8): a spurious binding flag can only
// push a leaf to the judge, never mint a false credit.
export function computeRepeatedBranches(goldenLeaves) {
  const pairs = (goldenLeaves || []).flatMap((leaf) => {
    const segs = String(leaf ?? '').split(' > ')
    return segs.map((seg, i) => [
      normalize(seg),
      i === 0 ? ROOT_SENTINEL : segs.slice(0, i).map(normalize).join(' > '),
    ])
  })
  const contexts = pairs.reduce((acc, [key, context]) => {
    const set = acc.get(key) || new Set()
    set.add(context)
    return acc.set(key, set)
  }, new Map())
  return [...contexts.entries()].filter(([, set]) => set.size >= 2).map(([key]) => key)
}

// Pure: the three-clause credit predicate — (1) value: some normalized declared
// value equals normalize(L.value); (2) dimension: normalize(D.base) ===
// normalize(L.dimSeg); (3) binding ancestor: if normalize(L.dimSeg) is binding,
// D.axis must be non-null AND some L.ancestor must contain D.axis as a normalized
// token — otherwise no axis constraint. The near-miss refusals fall out of it.
function declarationCredits(decl, parts, bindingSet) {
  const valueMatch = decl.values.some((v) => normalize(v) === normalize(parts.value))
  const dimMatch = normalize(decl.base) === normalize(parts.dimSeg)
  if (!valueMatch || !dimMatch) return false
  if (!bindingSet.has(normalize(parts.dimSeg))) return true
  if (!decl.axis) return false
  return parts.ancestors.some((a) => normalize(a).split(' ').includes(decl.axis))
}

// Pure: credit each golden leaf whose value + dimension + (for binding dims)
// binding-ancestor axis match some Iterates declaration. Credit record carries
// the verbatim declaration line as evidence.
export function creditByDeclaration(goldenLeaves, planMarkdown, repeatedBranches) {
  const decls = parseIteratesDeclarations(planMarkdown)
  const bindingSet = new Set(repeatedBranches || [])
  return (goldenLeaves || [])
    .map((leaf) => ({ leaf, decl: decls.find((d) => declarationCredits(d, splitLeaf(leaf), bindingSet)) }))
    .filter(({ decl }) => decl)
    .map(({ leaf, decl }) => ({ leaf, verdict: 'covered', evidence: decl.line, credited_by: 'declaration-expansion' }))
}

// Pure: header-field key normalization — lowercase, collapse every run of
// non-alphanumeric chars to a single space, trim. Distinct from D4 `normalize`
// (which preserves non-hyphen punctuation) so a label like "UX / Figma" keys to
// "ux figma" (D6, spec §"D6 — header-evidence crediting").
export function normalizeField(s) {
  return String(s ?? '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim()
}

// Pure: parse the leading "| Field | Value |" markdown table(s) into a
// field -> { value, row } map keyed by normalizeField. Only two-cell rows are
// taken (3+ column tables are skipped); separator rows and the literal "Field"
// header row are skipped; first occurrence of a key wins. `row` is the trimmed
// verbatim line (header-credit evidence).
export function extractPlanHeaderFields(planMarkdown) {
  return String(planMarkdown ?? '').split('\n').reduce((map, line) => {
    const cells = line.split('|').slice(1, -1).map((c) => c.trim())
    if (cells.length !== 2) return map
    const [field, value] = cells
    const key = normalizeField(field)
    if (!key || key === 'field' || /^-+$/.test(value)) return map
    return map.has(key) ? map : map.set(key, { value, row: line.trim() })
  }, new Map())
}

// Pure, non-throwing (RD-Q10): the host of the first http(s) URL in a string, or
// null if none parses. A non-URL value degrades to null -> no credit -> judge,
// never an exception.
export function urlHostInValue(value) {
  const m = String(value ?? '').match(/https?:\/\/[^\s\])|]+/)
  if (!m) return null
  try {
    return new URL(m[0]).host
  } catch {
    return null
  }
}

const HEADER_CREDIT_RULES = [
  { topSegment: 'ux design', field: 'ux figma', creditedBy: 'header-ux-evidence' },
  { topSegment: 'se design', field: 'design document', creditedBy: 'header-design-doc-evidence' },
]

// Pure: credit the two non-behavioral URL golden leaves from the plan header. A
// leaf whose top-level segment normalizes to the rule's topSegment and whose
// value is an http(s) URL is credited iff the matching header field is present,
// carries an http(s) URL, and that URL's host EQUALS the leaf URL's host (D6).
// Absent / non-URL / host-mismatch -> no credit (leaf falls to the judge).
export function creditByHeader(goldenLeaves, planMarkdown) {
  const fields = extractPlanHeaderFields(planMarkdown)
  return HEADER_CREDIT_RULES
    .map((rule) => {
      const leaf = (goldenLeaves || []).find((l) => {
        const parts = splitLeaf(l)
        return normalize(parts.firstSegment) === rule.topSegment && urlHostInValue(parts.value)
      })
      const entry = fields.get(rule.field)
      if (!leaf || !entry) return null
      const leafHost = urlHostInValue(splitLeaf(leaf).value)
      const fieldHost = urlHostInValue(entry.value)
      return leafHost && fieldHost && leafHost === fieldHost
        ? { leaf, verdict: 'covered', evidence: entry.row, credited_by: rule.creditedBy }
        : null
    })
    .filter(Boolean)
}

// Pure: one credit record per distinct golden OCCURRENCE (multiset semantics,
// fix round 1 finding 1). Duplicate-text golden leaves are distinct occurrences:
// a text credited by multiple records keeps up to its occurrence count in the
// golden (first wins), so a duplicated leaf is never silently swallowed by a
// per-text Set-dedup and never vanishes from both the credit and judge lanes.
export function unionCredits(goldenLeaves, ...creditLists) {
  const available = (goldenLeaves || []).reduce((m, l) => m.set(l, (m.get(l) || 0) + 1), new Map())
  const used = new Map()
  return creditLists.flat().filter((c) => {
    const u = used.get(c.leaf) || 0
    if (u >= (available.get(c.leaf) || 0)) return false
    used.set(c.leaf, u + 1)
    return true
  })
}

// Pure: residual = golden multiset minus credited multiset, preserving golden
// order — each credit record consumes exactly ONE occurrence of its leaf text,
// so an uncredited duplicate occurrence stays in the residual for the judge
// (fix round 1 finding 1).
export function filterResidual(goldenLeaves, credits) {
  const creditCounts = (credits || []).reduce((m, c) => m.set(c.leaf, (m.get(c.leaf) || 0) + 1), new Map())
  const consumed = new Map()
  return (goldenLeaves || []).filter((l) => {
    const c = consumed.get(l) || 0
    if (c >= (creditCounts.get(l) || 0)) return true
    consumed.set(l, c + 1)
    return false
  })
}

// Pure (fix round 1 finding 3): intersect the judge's verdicts with the residual
// multiset actually sent in the manifest. A verdict whose leaf is not a residual
// occurrence (e.g. the judge echoing the rubric's own Inputs example leaf, or a
// leaf already deterministically credited) is DROPPED and its name recorded —
// after intersection no overlap with the deterministic credits is possible, so
// combined can never double-count. Multiset-aware: at most count(residual, leaf)
// verdicts are kept per leaf text.
export function intersectJudgeVerdicts(judgeVerdicts, residualLeaves) {
  const available = (residualLeaves || []).reduce((m, l) => m.set(l, (m.get(l) || 0) + 1), new Map())
  const used = new Map()
  const tagged = (judgeVerdicts || []).map((v) => {
    const u = used.get(v.leaf) || 0
    const inResidual = u < (available.get(v.leaf) || 0)
    if (inResidual) used.set(v.leaf, u + 1)
    return { v, inResidual }
  })
  return {
    verdicts: tagged.filter((t) => t.inResidual).map((t) => t.v),
    dropped: tagged.filter((t) => !t.inResidual).map((t) => t.v.leaf),
  }
}

// Pure: split recall from deterministic credits + the judge's residual verdicts.
// deterministic / judge / combined are all counted over the FULL golden;
// leafCountMismatch re-bases to the residual count (RD-Q6); perLeaf is the union
// (RD-Q7). No double-count: residual and credited are disjoint by construction.
export function assembleSplitRecall({ total, deterministicCredits, judgeVerdicts }) {
  const deterministic_covered = deterministicCredits.length
  const residual_count = total - deterministic_covered
  const judge_covered = judgeVerdicts.filter((v) => v.verdict === 'covered').length
  return {
    recall: {
      total_golden_leaves: total,
      deterministic_covered,
      judge_covered,
      residual_count,
      deterministic: total ? deterministic_covered / total : 0,
      judge: total ? judge_covered / total : 0,
      combined: total ? (deterministic_covered + judge_covered) / total : 0,
    },
    perLeaf: [...deterministicCredits, ...judgeVerdicts],
    leafCountMismatch: judgeVerdicts.length !== residual_count,
  }
}

// Pure: the partially-filled recall object for the PENDING bundle. The pre-passes
// are pure and need no judge, so the deterministic leg is populated; judge /
// judge_covered / combined stay null until the judge result arrives (RD-Q5).
export function pendingRecall({ total, deterministicCredits }) {
  const deterministic_covered = deterministicCredits.length
  return {
    total_golden_leaves: total,
    deterministic_covered,
    residual_count: total - deterministic_covered,
    deterministic: total ? deterministic_covered / total : 0,
    judge: null,
    judge_covered: null,
    combined: null,
  }
}

// Pure: fills the pinned goldenOracle.md rubric template with the golden leaves,
// plan markdown, overlapRatio-prefiltered duplicate candidates, and the
// precomputed binding (sibling-repeated) branches. repeatedBranches defaults to
// [] so replay callers (which pass none) render "REPEATED_BRANCHES: []" — a
// semantic no-op (RD-Q2/Q3). String.replace on an absent token is a no-op.
// Fix round 1 finding 5 (self-check, code-side — NOT a rubric edit): any
// {{placeholder}} token surviving the fill (typo'd token, duplicated token, a
// future rubric edit without a matching replace) throws with the token name —
// an unfilled prompt must never reach the judge.
export function fillRubric(template, { goldenLeaves, planMarkdown, dupCandidates, repeatedBranches }) {
  const filled = String(template)
    .replace('{{golden_leaves}}', JSON.stringify(goldenLeaves || []))
    .replace('{{artifact_content}}', String(planMarkdown || ''))
    .replace('{{dup_candidates}}', JSON.stringify(dupCandidates || []))
    .replace('{{repeated_branches}}', JSON.stringify(repeatedBranches || []))
  const leftover = filled.match(/\{\{[a-z0-9_]+\}\}/)
  if (leftover) {
    throw new Error(`GOLDEN_ORACLE_UNFILLED_PLACEHOLDER: ${leftover[0]} survived the rubric fill`)
  }
  return filled
}

// Pure: assembles the scenario list shape findDuplicateCandidates expects
// ({ title, block }) from plan markdown scenario lines (`* <P1> Title text`).
export function extractScenariosForDupGate(planMarkdown) {
  const text = String(planMarkdown || '')
  return text.split('\n')
    .map((l) => l.match(/<P\d+>\s*(.+)$/))
    .filter(Boolean)
    .map((m) => ({ title: m[1].trim(), block: m[1].trim() }))
}

// I/O: writes a grader manifest mirroring llmGrader.mjs's spawnLlmGrader —
// fills the versioned rubric, writes it under runDir/eval/, and returns the
// manifest + expected result paths. Duplicate candidates are prefiltered by
// overlapRatio (via findDuplicateCandidates) before being handed to the judge.
// Task 4 (design §5.2): schema increments to 2 — a single stable request id
// (`recall-main`) plus a top-level `dispatch_receipt_path` naming the
// dispatcher-owned sidecar (`golden_oracle_recall_dispatch_receipt.json`) that
// Task 5's scorer compares against the calibration trials' execution identity.
export async function buildRecallManifest({ goldenLeaves, planMarkdown, runDir, rubricVersion, judgeModel, repeatedBranches }) {
  const evalDir = join(runDir, 'eval')
  await mkdir(evalDir, { recursive: true }).catch(() => {})

  const template = await readFile(RUBRIC_PATH, 'utf8')
  const dupCandidates = findDuplicateCandidates(extractScenariosForDupGate(planMarkdown))
  const filledPrompt = fillRubric(template, { goldenLeaves, planMarkdown, dupCandidates, repeatedBranches })

  const outputPath = join(evalDir, 'golden_oracle_recall_result.json')
  const dispatchReceiptPath = join(evalDir, 'golden_oracle_recall_dispatch_receipt.json')
  const manifest = {
    schema_version: 2,
    judge_model_id: judgeModel,
    rubric_version: rubricVersion,
    dispatch_receipt_path: dispatchReceiptPath,
    requests: [{
      request_id: 'recall-main',
      openclaw: {
        agentName: 'general-purpose',
        args: {
          task: filledPrompt,
          output_file: outputPath,
        },
      },
    }],
  }
  const manifestPath = join(evalDir, 'golden_oracle_recall_manifest.json')
  await writeFile(manifestPath, JSON.stringify(manifest, null, 2) + '\n', 'utf8')

  return { manifestPath, outputPath, dispatchReceiptPath }
}

// Pure: a `covered` verdict without non-empty quoted evidence is an untrustworthy
// judge output (spec §6 drift control — auditable per-leaf verdicts), not a
// legitimate score. `missed` verdicts are exempt: the rubric only asks for a
// quote "if missed" evidence is optional ("" is the documented value). Exported
// (Task 5) so calibrationReplay.mjs's three-trial scorer enforces the exact same
// invariant over calibration-replay verdicts instead of re-implementing it.
export function assertLeafHasEvidence(leaf) {
  const hasEvidence = Boolean(String(leaf.evidence || '').trim())
  if (leaf.verdict === 'covered' && !hasEvidence) {
    throw new Error(`GOLDEN_ORACLE_MISSING_EVIDENCE: covered verdict for leaf "${leaf.leaf}" has no quoted evidence`)
  }
  return leaf
}

// Pure: turns the judge's structured verdict JSON into the score record.
// recall = covered / total golden leaves; duplicateRate = judged duplicate
// pairs / totalScenarios. Every score record carries rubric_version (and,
// via buildRecallManifest's manifest, judge_model_id) so scores are only
// comparable within the same (model, rubric) pair.
export function parseJudgeVerdicts(resultJson, { totalScenarios = 0 } = {}) {
  const perLeaf = (resultJson && resultJson.per_leaf) || []
  perLeaf.forEach(assertLeafHasEvidence)
  const covered = perLeaf.filter((l) => l.verdict === 'covered').length
  const recall = perLeaf.length ? covered / perLeaf.length : 0
  const dupPairs = ((resultJson && resultJson.dup_pairs) || []).filter((p) => p.verdict === 'duplicate').length
  const duplicateRate = totalScenarios ? dupPairs / totalScenarios : 0
  return { recall, duplicateRate, perLeaf, rubricVersion: resultJson && resultJson.rubric_version }
}

// Pure: judge calibration + trust gate (spec §6). Replays the judge's covered|missed
// verdicts against the UNION of hand-labeled leaves — 19 from BCIN-8337.calibration.json
// + 5 from rubric-rule3.calibration.json, 24 labels across the two calibration sets —
// agreement below 90% flags the run's scores untrusted (drift control on the LLM judge
// itself).
const AGREEMENT_THRESHOLD = 0.9

export function judgeAgreement(judgeVerdicts, calibrationLabels) {
  const byLeaf = new Map((judgeVerdicts || []).map((v) => [v.leaf, v.verdict]))
  const labels = calibrationLabels || []
  const agree = labels.filter((l) => byLeaf.get(l.leaf) === l.label).length
  const agreement = labels.length ? agree / labels.length : 0
  return { agreement, trusted: agreement >= AGREEMENT_THRESHOLD }
}

// Task 6.4: wiring scoreGoldenOracle into the eval harness — composes the
// mechanical/pure pieces above with the raw-xmind golden and the judge result
// (when one exists) into a single score bundle.

// Pure: the rubric file's own "rubric_version" literal is the single source of
// truth for the version string — derived here rather than duplicated, so the
// score record can never drift from the pinned rubric (Task 6.4 handoff).
export function extractRubricVersion(template) {
  const m = String(template || '').match(/"rubric_version":\s*"([^"]+)"/)
  return m ? m[1] : null
}

// I/O: raw golden .xmind binary → xmindmark text (via @markxmind/markxmind-core,
// the same library xmindExporter.mjs uses in the write direction) → path-qualified
// terminal leaf labels. Exported (Task 6.4 fix round) so tests exercise this exact
// production path end-to-end instead of maintaining a parallel reimplementation.
export async function loadGoldenLeaves(featureId) {
  const buf = await readFile(goldenXmindPath(featureId))
  const arrayBuffer = buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength)
  const xmindMarkText = await parseXMindToXMindMarkFile(arrayBuffer)
  return parseXmindLeaves(xmindMarkText)
}

// I/O: a judge result may not exist yet (LLM_GRADER_BRIDGE=stub, or manifest
// mode before the outer orchestrator dispatches the judge). Absence is
// "pending", not an error.
async function tryReadJudgeResult(outputPath) {
  try {
    return JSON.parse(await readFile(outputPath, 'utf8'))
  } catch {
    return null
  }
}

// I/O, non-throwing: reads ONE calibration trial-set result file for the
// READ-ONLY diagnostic sidecar only (Task 6, design §5.3). Malformed/unreadable
// content is a CLASSIFICATION (precedence 1, "malformed result file"), never a
// throw — distinct from calibrationReplay.mjs's readTrialResultOrAbsent, which
// the trust-bearing score bundle still requires to hard-fail on malformed
// content (§7); this reader must never gate or soften that behavior.
async function readCalibrationResultForDiagnostic(path) {
  let raw
  try {
    raw = await readFile(path, 'utf8')
  } catch (err) {
    if (err && err.code === 'ENOENT') return { status: 'absent' }
    return { status: 'malformed', error: String((err && err.message) || err) }
  }
  try {
    const json = JSON.parse(raw)
    if (!json || typeof json !== 'object' || !Array.isArray(json.per_leaf)) {
      return { status: 'malformed', error: 'missing per_leaf array' }
    }
    return { status: 'present', perLeaf: json.per_leaf }
  } catch {
    return { status: 'malformed', error: 'invalid JSON' }
  }
}

// I/O: assembles calibrationDiagnostic.mjs's pure `trials` input — one row per
// trial number, each independently re-reading its (up to two) result files via
// the non-throwing reader above, and (when the score bundle computed one)
// carrying that SAME trial's canonical contract digest so the diagnostic never
// recomputes — just reports — the contract identity scoreThreeTrialCalibration
// already validated.
async function buildDiagnosticTrials(replay, calibrationTrials) {
  const trialNumbers = [...new Set(replay.requests.map((r) => r.trial))].sort((a, b) => a - b)
  return Promise.all(trialNumbers.map(async (trial) => {
    const requests = replay.requests.filter((r) => r.trial === trial)
    const files = await Promise.all(requests.map(async (r) => ({
      setKey: r.set_key, resultFile: r.outputFile, ...(await readCalibrationResultForDiagnostic(r.outputFile)),
    })))
    const contractRow = calibrationTrials && calibrationTrials.find((t) => t.trial === trial)
    return { trial, contractSha256: contractRow ? contractRow.contract_sha256 : null, files }
  }))
}

// I/O: scores the three-trial calibration bundle (calibrationReplay.mjs,
// UNCHANGED trust semantics — a malformed/invalid/evidence-less result still
// hard-fails, per §7) and, independently, builds + atomically writes the
// READ-ONLY diagnostic sidecar (Task 6, design §5.3). The diagnostic is
// computed from a SEPARATE, non-throwing re-read of the same result files and
// never influences `calibration`/`untrusted` — they are returned exactly as
// scoreThreeTrialCalibration produced them, un-post-processed. When scoring
// throws (a malformed result, an evidence-less covered verdict, etc.), the
// diagnostic is still built from whatever IS readable and written BEFORE the
// original error is re-thrown — a diagnosis of the very failure must survive
// it, since "malformed result file" is itself precedence-1 in the diagnostic's
// classification (design §5.3), not a condition the diagnostic path may skip.
async function scoreCalibrationAndDiagnose({
  calibrationSets, replay, rubricTemplate, rubricVersion,
  recallResultExists, recallManifestPath, recallDispatchReceiptPath, runDir,
}) {
  let calibration = null
  let untrusted = null
  let scoreError = null
  try {
    ;({ calibration, untrusted } = await scoreThreeTrialCalibration({
      calibrationSets, replay, rubricTemplate, rubricVersion,
      recallResultExists, recallManifestPath, recallDispatchReceiptPath,
    }))
  } catch (err) {
    scoreError = err
  }

  let diagnosticPath = null
  if (calibrationSets && replay.requests.length) {
    const trials = await buildDiagnosticTrials(replay, calibration && calibration.trials)
    const expectedLeaves = calibrationSets.flatMap((set) => set.labels.map((l) => ({ leaf: l.leaf, setKey: set.key, label: l.label })))
    const diagnostic = buildCalibrationDiagnostic({
      trials, expectedLeaves, aggregateContractSha256: calibration ? calibration.contract_sha256 : null,
    })
    diagnosticPath = join(runDir, 'eval', 'golden_oracle_calibration_diagnostic.json')
    await writeJsonAtomic(diagnosticPath, diagnostic)
  }

  if (scoreError) throw scoreError
  return { calibration, untrusted, diagnosticPath }
}

// Shared by "no judge ran yet" (stub mode) and "manifest mode, recall result not
// written yet" — judge recall stays honestly null while the deterministic leg,
// computed by the pure pre-passes, is populated (RD-Q5). calibration/untrusted
// are threaded in independently of the recall result.
function pendingScoreBundle({ size, manifestPath, replayManifestPath = null, rubricVersion, judgeModel, calibration = null, untrusted = null, total = 0, deterministicCredits = [], iteratesAccounting = null, calibrationDiagnosticPath = null }) {
  return {
    size,
    recallManifestPath: manifestPath,
    replayManifestPath,
    bundle_version: 3,
    recall: pendingRecall({ total, deterministicCredits }),
    duplicateRate: null,
    perLeaf: null,
    deterministicCredits,
    droppedJudgeVerdicts: null,
    iteratesAccounting,
    leafCountMismatch: null,
    calibration,
    untrusted,
    calibrationDiagnosticPath,
    rubric_version: rubricVersion,
    judge_model_id: judgeModel,
  }
}

// I/O: composes scorePlanSize + parseXmindLeaves(golden) + buildRecallManifest +
// a SEPARATE buildCalibrationReplayManifest into one golden-oracle score bundle
// (spec §6, ADR 0017). The trust gate (`untrusted`) is sourced from the calibration
// REPLAY — a distinct judge invocation over ALL labeled rows (incl. the injected
// negative control) × the pinned plan-snapshot(s) — never from the main-recall
// verdicts, so regenerating the current plan can no longer rot the calibration set.
// The recall manifest still targets the CURRENT plan with the real golden leaves
// only. parseJudgeVerdicts's GOLDEN_ORACLE_MISSING_EVIDENCE is never caught here —
// it surfaces to the caller.
export async function scoreGoldenOracle({ featureId, planMarkdown, runDir }) {
  const size = scorePlanSize(planMarkdown)
  const goldenLeaves = await loadGoldenLeaves(featureId)
  const rubricTemplate = await readFile(RUBRIC_PATH, 'utf8')
  const rubricVersion = extractRubricVersion(rubricTemplate)
  const judgeModel = process.env.GOLDEN_ORACLE_JUDGE_MODEL || null

  // Deterministic pre-passes (pure) — computed up front, before any judge. Their
  // credited leaves are removed from the golden set handed to the judge.
  // Fix round 1 finding 4: malformed Iterates lines are accounted + warned about,
  // never silently indistinguishable from "no declarations".
  const iteratesAccounting = accountIteratesLines(planMarkdown)
  if (iteratesAccounting.rejected.length) {
    console.warn(`GOLDEN_ORACLE_REJECTED_ITERATES_LINES: ${iteratesAccounting.rejected.length} Iterates-like line(s) failed the ADR-0018 grammar and credit nothing: ${iteratesAccounting.rejected.join('; ')}`)
  }
  const repeatedBranches = computeRepeatedBranches(goldenLeaves)
  const deterministicCredits = unionCredits(
    goldenLeaves,
    creditByDeclaration(goldenLeaves, planMarkdown, repeatedBranches),
    creditByHeader(goldenLeaves, planMarkdown),
  )
  const residual = filterResidual(goldenLeaves, deterministicCredits)
  const total = goldenLeaves.length

  // Main recall manifest — the CURRENT plan × the RESIDUAL golden leaves only,
  // plus the precomputed binding branches as a data input.
  const { manifestPath, outputPath, dispatchReceiptPath: recallDispatchReceiptPath } = await buildRecallManifest({
    goldenLeaves: residual, planMarkdown, runDir, rubricVersion, judgeModel, repeatedBranches,
  })

  // Calibration replay — UNCHANGED prompt architecture: full labeled sets over
  // pinned snapshots, no residual filtering. Task 5 (design §5.2): now THREE
  // identical trials per set, aggregated + bound to the main recall's dispatch
  // identity by scoreThreeTrialCalibration (calibrationReplay.mjs). `untrusted`
  // is sourced from that bundle, independent of the main-recall verdict content.
  const calibrationSets = await loadCalibrationReplaySets(featureId)
  const replay = await buildCalibrationReplayManifest({
    runDir, rubricVersion, judgeModel, rubricTemplate, calibrationSets,
  })

  const mode = process.env.LLM_GRADER_BRIDGE || 'manifest'
  const resultJson = mode === 'stub' ? null : await tryReadJudgeResult(outputPath)
  const { calibration, untrusted, diagnosticPath: calibrationDiagnosticPath } = mode === 'stub'
    ? { calibration: null, untrusted: null, diagnosticPath: null }
    : await scoreCalibrationAndDiagnose({
        calibrationSets, replay, rubricTemplate, rubricVersion,
        recallResultExists: Boolean(resultJson),
        recallManifestPath: manifestPath,
        recallDispatchReceiptPath,
        runDir,
      })

  if (!resultJson) {
    return pendingScoreBundle({
      size, manifestPath, replayManifestPath: replay.manifestPath,
      rubricVersion, judgeModel, calibration, untrusted,
      total, deterministicCredits, iteratesAccounting, calibrationDiagnosticPath,
    })
  }

  // parseJudgeVerdicts still enforces GOLDEN_ORACLE_MISSING_EVIDENCE over the
  // residual verdicts and yields duplicateRate; its own scalar recall is unused —
  // recall is assembled split over the full golden below.
  const parsed = parseJudgeVerdicts(resultJson, { totalScenarios: size.scenarioCount })

  // Fix round 1 finding 3: only verdicts for leaves actually IN the residual
  // manifest count; strays are dropped, recorded, and warned about.
  const { verdicts: judgeVerdicts, dropped } = intersectJudgeVerdicts(parsed.perLeaf, residual)
  if (dropped.length) {
    console.warn(`GOLDEN_ORACLE_OUT_OF_RESIDUAL_VERDICTS: dropped ${dropped.length} judge verdict(s) not in the residual manifest: ${dropped.join('; ')}`)
  }

  const { recall, perLeaf, leafCountMismatch } = assembleSplitRecall({
    total, deterministicCredits, judgeVerdicts,
  })

  // Fix round 1 finding 1: a verdict-count mismatch is surfaced loudly at the
  // I/O edge, not just written into the bundle — with per-occurrence multiset
  // accounting it should be structurally impossible unless the judge itself
  // under- or over-returns.
  if (leafCountMismatch) {
    console.error(`GOLDEN_ORACLE_LEAF_COUNT_MISMATCH: judge returned ${judgeVerdicts.length} in-residual verdict(s) for a residual of ${recall.residual_count} — omitted leaves are scored as not covered`)
  }

  return {
    size,
    recallManifestPath: manifestPath,
    replayManifestPath: replay.manifestPath,
    bundle_version: 3,
    recall,
    duplicateRate: parsed.duplicateRate,
    perLeaf,
    deterministicCredits,
    droppedJudgeVerdicts: { count: dropped.length, leaves: dropped },
    iteratesAccounting,
    leafCountMismatch,
    calibration,
    untrusted,
    calibrationDiagnosticPath,
    rubric_version: rubricVersion,
    judge_model_id: judgeModel,
  }
}
