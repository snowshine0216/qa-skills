// Phase-order parity: SKILL.md's phase tables vs run.sh's actual execution
// order (drift-remediation plan §5), now generator-aware.
//
// `run.sh` is the phase-order AUTHORITY. This test mechanically parses the
// ordered `run_phase` calls out of each generator branch and compares them
// with the documented tables — it deliberately does NOT introduce a shared
// phase registry in production code, which is deferred to the decomposition
// plan. Parsing the authority keeps the single source of truth where it
// already is.
//
// After Stage 2 the script branches after Phase 2.5. A file-order scan would
// see v5 + 4.5/5b/7 AND 3…7, which is neither pipeline. Each arm is parsed
// separately. Nested conditionals: comprehensive 4c, and simplified
// v5-review / v5-refactor (same not_run shape as 4c).

import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { repoRoot } from '../../../../../test-support/testRoots.mjs'

const SKILL_ROOT = join(repoRoot(), 'skills', 'qa-plan-orchestrator')
const RUN_SH = readFileSync(join(SKILL_ROOT, 'scripts', 'run.sh'), 'utf8')
const SKILL_MD = readFileSync(join(SKILL_ROOT, 'SKILL.md'), 'utf8')

const COMPREHENSIVE_LABELS = [
  '0', '0.5', '1', '2', '2.5', 'clarification', '3', '4a', '4c', '4b', '4.5', '5a', '5b', '6', '7',
]
const SIMPLIFIED_LABELS = [
  '0', '0.5', '1', '2', '2.5', 'clarification', 'v5-analyze', 'v5-outline', 'v5-draft', 'v5-review', 'v5-refactor', '4.5', '5b', '7',
]
const OMITTED_ON_SIMPLIFIED = ['3', '4a', '4c', '4b', '5a', '6']

const PHASE_LABEL_RE = '([0-9]+(?:\\.[0-9]+)?[a-z]?|v5-[a-z]+|clarification)'

// phase0_5 -> "0.5", phase4a -> "4a", phase4_5 -> "4.5", phase_v5_analyze -> "v5-analyze"
function phaseLabel(phaseId) {
  if (phaseId === 'phase_clarification') return 'clarification'
  if (phaseId.startsWith('phase_v5_')) return phaseId.slice('phase_'.length).replace(/_/g, '-')
  return phaseId.replace(/^phase/, '').replace(/_/g, '.')
}

function countIfFi(line) {
  const opens = (line.match(/(?:^|;\s*|then\s+|do\s+|else\s+)if\s/g) || []).length
  const closes = (line.match(/(?:^|;\s*)fi\b/g) || []).length
  return { opens, closes }
}

function eachRunPhase(line, onCall) {
  for (const m of line.matchAll(/(?:^|[;&|)]\s*|then\s+|do\s+|else\s+)run_phase\s+([^\s;&|)]+)/g)) {
    onCall(m[1])
  }
}

/**
 * Ordered `run_phase <name>` invocations from run.sh, each tagged with whether
 * it sits inside a conditional block.
 *
 * `run_phase() {` (the definition) is not matched: the regex requires
 * whitespace before the phase argument, and the definition is followed by `(`.
 * Shell nesting depth is tracked so the 4c gate is identified as conditional
 * structurally, rather than by hardcoding "4c is the conditional one".
 */
function parseRunPhaseCalls(script) {
  const calls = []
  let depth = 0
  for (const raw of script.split('\n')) {
    const line = raw.trim()
    if (line.startsWith('#')) continue

    const { opens, closes } = countIfFi(line)
    eachRunPhase(line, (phaseId) => {
      calls.push({ phaseId, conditional: depth + opens > 0 })
    })
    depth = Math.max(0, depth + opens - closes)
  }
  return calls
}

/**
 * Prefix (0…2.5) plus each generator arm. Nested conditionals inside an arm
 * (the 4c stamp gate) stay conditional; the generator if/else itself is the
 * sequence branch, not a per-phase skip.
 */
function parseGeneratorPhaseBranches(script) {
  const prefix = []
  const simplifiedArm = []
  const comprehensiveArm = []
  let depth = 0
  let thenDepth = null
  let elseDepth = null

  for (const raw of script.split('\n')) {
    const line = raw.trim()
    if (line.startsWith('#')) continue

    const { opens, closes } = countIfFi(line)
    const isGeneratorIf = /if\s+\[\[\s*"\$\{GENERATOR\}"\s*==\s*"simplified"/.test(line)
    const isGeneratorElse = thenDepth != null && elseDepth == null
      && /^(?:else)\b/.test(line)
      && depth === thenDepth

    eachRunPhase(line, (phaseId) => {
      const callDepth = depth + opens
      const inThen = thenDepth != null && elseDepth == null && callDepth >= thenDepth
      const inElse = elseDepth != null && callDepth >= elseDepth
      const armFloor = inElse ? elseDepth : inThen ? thenDepth : 0
      const call = { phaseId, conditional: callDepth > armFloor }
      if (inThen) simplifiedArm.push(call)
      else if (inElse) comprehensiveArm.push(call)
      else prefix.push(call)
    })

    depth = Math.max(0, depth + opens - closes)
    if (isGeneratorIf) thenDepth = depth
    if (isGeneratorElse) elseDepth = depth
    if (thenDepth != null && depth < thenDepth) {
      thenDepth = null
      elseDepth = null
    }
  }

  return {
    prefix,
    simplified: [...prefix, ...simplifiedArm],
    comprehensive: [...prefix, ...comprehensiveArm],
  }
}

function parseOnePhaseTable(lines, headerIndex) {
  const labels = []
  for (let i = headerIndex + 2; i < lines.length; i += 1) {
    if (!lines[i].startsWith('|')) break
    const m = lines[i].match(new RegExp(`^\\|\\s*${PHASE_LABEL_RE}\\s*\\|`))
    if (m) labels.push(m[1])
  }
  return labels
}

function precedingHeading(lines, index) {
  for (let i = index - 1; i >= 0; i -= 1) {
    const m = lines[i].match(/^#{1,4}\s+(.*)/)
    if (m) return m[1]
  }
  return ''
}

/**
 * Phase labels from SKILL.md PHASE tables. A `comprehensive` / `simplified`
 * heading owns the next `| Phase | Name |` table. An unlabeled first table is
 * the Current QPO / comprehensive table (the pre-Stage-2 shape).
 */
function parsePhaseTables(markdown) {
  const lines = markdown.split('\n')
  const tables = { comprehensive: [], simplified: [] }
  let sawLabeled = false
  for (let i = 0; i < lines.length; i += 1) {
    if (!/^\|\s*Phase\s*\|\s*Name\s*\|/.test(lines[i])) continue
    const heading = precedingHeading(lines, i)
    const labels = parseOnePhaseTable(lines, i)
    if (/`comprehensive`/.test(heading) || /\bcomprehensive\b/i.test(heading)) {
      tables.comprehensive = labels
      sawLabeled = true
    } else if (/`simplified`/.test(heading) || /\bsimplified\b/i.test(heading)) {
      tables.simplified = labels
      sawLabeled = true
    } else if (!sawLabeled && tables.comprehensive.length === 0) {
      tables.comprehensive = labels
    }
  }
  return tables
}

const CALLS = parseRunPhaseCalls(RUN_SH)
const BRANCHES = parseGeneratorPhaseBranches(RUN_SH)
const DOCUMENTED = parsePhaseTables(SKILL_MD)

describe('run.sh is the phase-order authority', () => {
  it('parses a plausible number of run_phase calls (parser is not silently empty)', () => {
    expect(CALLS.length).toBeGreaterThanOrEqual(14)
    expect(CALLS[0].phaseId).toBe('phase0')
    expect(CALLS[CALLS.length - 1].phaseId).toBe('phase7')
  })

  it('comprehensive arm is the fifteen-stage Current QPO order, only 4c conditional', () => {
    expect(BRANCHES.comprehensive.map((c) => phaseLabel(c.phaseId))).toEqual(COMPREHENSIVE_LABELS)
    expect(BRANCHES.comprehensive.filter((c) => c.conditional).map((c) => phaseLabel(c.phaseId)))
      .toEqual(['4c'])
  })

  it('simplified arm is 0…2.5 + clarification + four v5 + 4.5 + 5b + 7 and never 3/4a/4c/4b/5a/6', () => {
    const labels = BRANCHES.simplified.map((c) => phaseLabel(c.phaseId))
    expect(labels).toEqual(SIMPLIFIED_LABELS)
    expect(BRANCHES.simplified.filter((c) => c.conditional).map((c) => phaseLabel(c.phaseId)))
      .toEqual(['v5-review', 'v5-refactor'])
    for (const omitted of OMITTED_ON_SIMPLIFIED) expect(labels).not.toContain(omitted)
  })

  it('does not swallow nextV5Action failures at the review/refactor gates', () => {
    const captures = RUN_SH.split('\n')
      .map((line) => line.trim())
      .filter((line) => line.includes('nextV5Action.mjs'))
    expect(captures).toHaveLength(2)
    for (const line of captures) {
      expect(line).toMatch(/V5_NEXT="\$\(node "\$\{SCRIPT_DIR\}\/lib\/generator\/nextV5Action\.mjs" "\$\{RUN_DIR\}"\)"/)
      expect(line).not.toMatch(/2>\/dev\/null/)
      expect(line).not.toMatch(/\|\|\s*true/)
    }
    expect(RUN_SH).toMatch(/if \[\[ "\$\{V5_NEXT\}" == "review" \|\| "\$\{V5_NEXT\}" == "refactor" \]\]/)
    expect(RUN_SH).toMatch(/if \[\[ "\$\{V5_NEXT\}" == "refactor" \]\]/)
  })

  it('runs 4.5 between 4b and 5a on the comprehensive arm, not after phase 6', () => {
    const order = BRANCHES.comprehensive.map((c) => phaseLabel(c.phaseId))
    expect(order.indexOf('4.5')).toBeGreaterThan(order.indexOf('4b'))
    expect(order.indexOf('4.5')).toBeLessThan(order.indexOf('5a'))
    expect(order.indexOf('4.5')).toBeLessThan(order.indexOf('6'))
  })
})

describe('the run_phase parser sees phases in every shape run.sh could use', () => {
  const cases = [
    ['line start', 'run_phase phase9', 'phase9', false],
    ['case arm', 'fast) run_phase phase9 ;;', 'phase9', false],
    ['one-line if', 'if [[ -n "$X" ]]; then run_phase phase9; fi', 'phase9', true],
    ['after &&', '[[ -n "$X" ]] && run_phase phase9', 'phase9', false],
    ['inside then block', 'if [[ -n "$X" ]]; then\n  run_phase phase9\nfi', 'phase9', true],
  ]

  for (const [label, snippet, expectedId, expectedConditional] of cases) {
    it(`detects a run_phase call ${label}`, () => {
      const parsed = parseRunPhaseCalls(snippet)
      expect(parsed.map((c) => c.phaseId)).toContain(expectedId)
      expect(parsed.find((c) => c.phaseId === expectedId).conditional).toBe(expectedConditional)
    })
  }

  it('does not treat the run_phase function definition as a call', () => {
    expect(parseRunPhaseCalls('run_phase() {\n  local phase_name="$1"\n}')).toEqual([])
  })

  it('splits a generator if/else into two arms and keeps 4c nested-conditional', () => {
    const snippet = [
      'run_phase phase0',
      'run_phase phase2_5',
      'if [[ "${GENERATOR}" == "simplified" ]]; then',
      '  run_phase phase_v5_analyze',
      '  V5_NEXT="$(node "${SCRIPT_DIR}/lib/generator/nextV5Action.mjs" "${RUN_DIR}")"',
      '  if [[ "${V5_NEXT}" == "review" || "${V5_NEXT}" == "refactor" ]]; then',
      '    run_phase phase_v5_review',
      '  fi',
      '  run_phase phase7',
      'else',
      '  run_phase phase3',
      '  if [[ "${MODE}" == "exhaustive" ]]; then',
      '    run_phase phase4c',
      '  fi',
      '  run_phase phase7',
      'fi',
    ].join('\n')
    const parsed = parseGeneratorPhaseBranches(snippet)
    expect(parsed.simplified.map((c) => c.phaseId)).toEqual([
      'phase0', 'phase2_5', 'phase_v5_analyze', 'phase_v5_review', 'phase7',
    ])
    expect(parsed.simplified.find((c) => c.phaseId === 'phase_v5_review').conditional).toBe(true)
    expect(parsed.comprehensive.map((c) => c.phaseId)).toEqual(['phase0', 'phase2_5', 'phase3', 'phase4c', 'phase7'])
    expect(parsed.comprehensive.find((c) => c.phaseId === 'phase4c').conditional).toBe(true)
    expect(parsed.comprehensive.find((c) => c.phaseId === 'phase3').conditional).toBe(false)
  })
})

describe('SKILL.md phase table matches run.sh', () => {
  it('documents the comprehensive Current QPO sequence in execution order', () => {
    expect(DOCUMENTED.comprehensive).toEqual(BRANCHES.comprehensive.map((c) => phaseLabel(c.phaseId)))
  })

  it('documents the simplified Dynamic-template-v5 sequence in execution order', () => {
    expect(DOCUMENTED.simplified).toEqual(BRANCHES.simplified.map((c) => phaseLabel(c.phaseId)))
  })

  it('marks simplified v5-review and v5-refactor as conditional', () => {
    const review = SKILL_MD.split('\n').find((l) => /^\|\s*v5-review\s*\|/.test(l))
    const refactor = SKILL_MD.split('\n').find((l) => /^\|\s*v5-refactor\s*\|/.test(l))
    expect(review).toBeTruthy()
    expect(refactor).toBeTruthy()
    expect(review).toMatch(/conditional/i)
    expect(refactor).toMatch(/conditional/i)
  })

  it('marks the conditionally-dispatched comprehensive phase as conditional', () => {
    const row = SKILL_MD.split('\n').find((l) => /^\|\s*4c\s*\|/.test(l))
    expect(row).toBeTruthy()
    expect(row).toMatch(/conditional|exhaustive draft only/i)
  })

  it('names run.sh as the authority so the next reader knows which file wins', () => {
    expect(SKILL_MD).toMatch(/run\.sh` is the phase-order authority|phase-order authority/i)
  })

  it('says 3 / 4a / 4c / 4b / 5a / 6 do not run on simplified', () => {
    expect(SKILL_MD).toMatch(/do not run/i)
    expect(SKILL_MD).toMatch(/4a/)
    expect(SKILL_MD).toMatch(/5a/)
  })
})
