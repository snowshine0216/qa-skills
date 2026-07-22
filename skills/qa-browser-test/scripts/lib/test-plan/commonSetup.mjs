// Pure: Common Setup resolution at expansion time (Task 2.2b, plan amendment
// 2026-07-11 — design doc §3 / CONTEXT.md "Common Setup block").
//
// Grammar (Task 2.4 authoring contract): a `## Common Setup` heading in
// Pre-Requisites holds one or more `### CS-N` entries, each followed by a flat
// bullet list of concrete setup steps. Scenario steps reference a block via
// `From Common Setup CS-1 …` instead of restating it. References are resolved
// HERE, at expansion time, so the executor subagent never sees an unresolved
// reference — no silent degrade: an unknown ref keeps its step verbatim and
// returns a visible warning.

// Ship-review finding (item 005, parity-recall-fix): qa-plan-orchestrator's exhaustive-mode
// phase4a shard prompt (phaseDescriptions/phase4aExhaustive.mjs's shardCommonSetupPrefix) went on
// to generate shard-unique ids like `CS-p1-1` / `CS-su-p1-1` — a prefix segment PLUS a block
// number, not the single flat number this grammar originally assumed — without this consumer's
// regex being updated in step. The two-part `CS-\d+` id match silently failed to recognize these
// blocks/refs at all (not even as an "unknown ref" warning — the ref regex simply didn't match, so
// the reference text passed through completely unrecognized), so any exhaustive-mode plan's
// Common Setup blocks and references (confirmed live in BCIN-8337's shipped qa_plan_final.md)
// would silently fail to resolve at execution time. The id grammar now accepts one or more
// hyphen-joined alphanumeric segments after `CS-` (`CS-1`, `CS-p1-1`, `CS-su-p1-1`, ...) — the
// producer and consumer share one grammar again.
const CS_ID_RE = 'CS-[a-zA-Z0-9]+(?:-[a-zA-Z0-9]+)*'
const CS_HEADING_RE = /^##\s+Common Setup\s*$/
const CS_ENTRY_RE = new RegExp(`^###\\s+(${CS_ID_RE})\\s*$`)
// CS-N step bullets MUST be indented (>=1 leading space). Real qa_plan_final.md
// documents have no heading between Pre-Requisites content and the flush-left
// category tree ("- EndToEnd", ...) that follows it — a flush-left bullet is
// how we tell "still inside Common Setup" apart from "the category tree
// started". See isSectionEnd below.
const CS_STEP_RE = /^\s+[-*]\s+(.+)$/
const SECTION_HEADING_RE = /^##\s+\S/
const TOP_LEVEL_BULLET_RE = /^[-*]\s+/
const CS_REF_RE = new RegExp(`^From Common Setup (${CS_ID_RE})\\s*(.*)$`)
const TRAILING_PREFIX_RE = /^,\s*/

// Pure: true once we've left the Common Setup block — either another H1/H2
// heading, or a flush-left bullet (the start of the plan's category tree,
// which shares the "-"/"*" bullet glyph with CS steps but is never indented).
function isSectionEnd(rawLine) {
  return SECTION_HEADING_RE.test(rawLine.trim()) || TOP_LEVEL_BULLET_RE.test(rawLine)
}

// Pure: lines strictly between the `## Common Setup` heading and the section
// end (see isSectionEnd) — the raw material for parseEntries.
function extractSectionLines(lines, startIdx) {
  const sectionLines = []
  for (let i = startIdx + 1; i < lines.length; i += 1) {
    if (isSectionEnd(lines[i])) break
    sectionLines.push(lines[i])
  }
  return sectionLines
}

// Pure: fold section lines into [{id, steps}], attaching each indented
// bullet to the most recently opened CS-N entry. Bullets before any entry
// are ignored.
function parseEntries(sectionLines) {
  return sectionLines.reduce((blocks, rawLine) => {
    const entryMatch = rawLine.trim().match(CS_ENTRY_RE)
    if (entryMatch) return [...blocks, { id: entryMatch[1], steps: [] }]

    const bulletMatch = blocks.length > 0 && rawLine.match(CS_STEP_RE)
    if (!bulletMatch) return blocks
    const last = blocks[blocks.length - 1]
    const step = { action: bulletMatch[1].trim(), expected: '' }
    return [...blocks.slice(0, -1), { ...last, steps: [...last.steps, step] }]
  }, [])
}

// Pure: parse the `## Common Setup` block (if any) out of raw QA-plan
// markdown into [{id, steps}]. Returns [] when no such block is present.
export function parseCommonSetup(planText) {
  const lines = String(planText || '').split('\n')
  const startIdx = lines.findIndex((l) => CS_HEADING_RE.test(l.trim()))
  if (startIdx === -1) return []
  return parseEntries(extractSectionLines(lines, startIdx))
}

function findBlock(csBlocks, id) {
  return csBlocks.find((b) => b.id === id) || null
}

// Pure: attach a pure CS-ref step's own `expected` onto the last inlined
// step when there's no trailing action step to carry it — otherwise the
// expected text is silently dropped (Task 2.2b review finding). Identity
// when there's nothing to attach or nowhere to attach it.
function withCarriedExpected(inlined, expected) {
  if (!expected || inlined.length === 0) return inlined
  const last = inlined[inlined.length - 1]
  return [...inlined.slice(0, -1), { ...last, expected }]
}

// Pure: resolve a single step. Non-referencing steps pass through unchanged.
// A resolved reference is replaced by the block's steps (order preserved);
// any trailing text after the CS-N token becomes its own step, carrying the
// original step's `expected`. A pure reference (no trailing text) instead
// carries its `expected` onto the last inlined step, so it's never dropped.
// An unknown ref is kept verbatim with a warning. A ref to a block that
// EXISTS but has zero steps is treated the same way — never a silent
// zero-step resolution (PR #317 review finding: an empty block used to
// vanish the step and its expected text with no trace).
function resolveStep(step, csBlocks) {
  const match = String(step.action || '').match(CS_REF_RE)
  if (!match) return { steps: [step], warnings: [] }

  const [, id, trailingRaw] = match
  const block = findBlock(csBlocks, id)
  if (!block) return { steps: [step], warnings: [{ ref: id, action: step.action }] }
  if (block.steps.length === 0) {
    return { steps: [step], warnings: [{ ref: id, action: step.action, reason: 'empty block' }] }
  }

  const trailing = trailingRaw.replace(TRAILING_PREFIX_RE, '').trim()
  const inlined = block.steps.map((s) => ({ ...s }))
  const tail = trailing ? [{ action: trailing, expected: step.expected }] : []
  const steps = tail.length ? [...inlined, ...tail] : withCarriedExpected(inlined, step.expected)
  return { steps, warnings: [] }
}

// Pure: resolve every `From Common Setup CS-N …` reference in `steps`
// against `csBlocks`. Identity when csBlocks is empty/missing or no step
// references Common Setup — required for byte-identical back-compat render.
export function resolveCommonSetupRefs(steps, csBlocks) {
  const blocks = csBlocks || []
  const resolved = (steps || []).map((step) => resolveStep(step, blocks))
  return {
    steps: resolved.flatMap((r) => r.steps),
    warnings: resolved.flatMap((r) => r.warnings),
  }
}
