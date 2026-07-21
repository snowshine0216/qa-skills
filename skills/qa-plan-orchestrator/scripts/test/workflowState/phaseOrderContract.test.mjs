// Phase-order parity: SKILL.md's phase table vs run.sh's actual execution order
// (drift-remediation plan §5).
//
// `run.sh` is the phase-order AUTHORITY. This test mechanically parses the
// ordered `run_phase` calls out of it and compares them with the documented
// table — it deliberately does NOT introduce a shared phase registry in
// production code, which is deferred to the decomposition plan. Parsing the
// authority keeps the single source of truth where it already is.
//
// The drift this catches is real and was shipped: the table omitted phases 0.5
// and 2.5 completely, and listed 4.5 after phase 6 while its own description
// said it runs between 4b and 5a. An operator reading it would have expected
// the XF audit to see a phase-6-refactored draft.

import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { repoRoot } from '../../../../../test-support/testRoots.mjs'

const SKILL_ROOT = join(repoRoot(), 'skills', 'qa-plan-orchestrator')
const RUN_SH = readFileSync(join(SKILL_ROOT, 'scripts', 'run.sh'), 'utf8')
const SKILL_MD = readFileSync(join(SKILL_ROOT, 'SKILL.md'), 'utf8')

// phase0_5 -> "0.5", phase4a -> "4a", phase4_5 -> "4.5"
function phaseLabel(phaseId) {
  return phaseId.replace(/^phase/, '').replace(/_/g, '.')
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
    if (line.startsWith('#')) continue // prose comments say "if" constantly

    // Count openers and closers on the SAME line: run.sh uses both multi-line
    // blocks and one-liners (`if [[ -z "$X" ]]; then ...; exit 1; fi`), so a
    // start-of-line-only `fi` check would leak depth forever and mark every
    // later phase conditional.
    const opens = (line.match(/(?:^|;\s*|then\s+|do\s+|else\s+)if\s/g) || []).length
    const closes = (line.match(/(?:^|;\s*)fi\b/g) || []).length

    // `run_phase` as a COMMAND, wherever it appears — not just at line start.
    // A phase added in a `case` arm (`fast) run_phase phase8 ;;`), behind an
    // `&&`, or in a one-liner `if ...; then run_phase phase8; fi` would
    // otherwise be invisible to this parser, and an undocumented phase would
    // then keep BOTH the order test and the "documents every executed phase"
    // test green — a false green on exactly the drift this guard exists for.
    for (const m of line.matchAll(/(?:^|[;&|)]\s*|then\s+|do\s+|else\s+)run_phase\s+([^\s;&|)]+)/g)) {
      calls.push({ phaseId: m[1], conditional: depth + opens > 0 })
    }

    depth = Math.max(0, depth + opens - closes)
  }
  return calls
}

/**
 * Phase labels from the SKILL.md PHASE table, in document order.
 *
 * Scoped to the table whose header is `| Phase | Name | Description |` — the
 * document also contains an exit-code table whose first column is numeric, and
 * a naive row scan silently merged the two.
 */
function parsePhaseTable(markdown) {
  const lines = markdown.split('\n')
  const header = lines.findIndex((l) => /^\|\s*Phase\s*\|\s*Name\s*\|/.test(l))
  if (header === -1) return []
  const labels = []
  for (let i = header + 2; i < lines.length; i += 1) { // +2 skips the |---| rule
    if (!lines[i].startsWith('|')) break
    const m = lines[i].match(/^\|\s*([0-9]+(?:\.[0-9]+)?[a-z]?)\s*\|/)
    if (m) labels.push(m[1])
  }
  return labels
}

const CALLS = parseRunPhaseCalls(RUN_SH)
const DOCUMENTED = parsePhaseTable(SKILL_MD)

describe('run.sh is the phase-order authority', () => {
  it('parses a plausible number of run_phase calls (parser is not silently empty)', () => {
    expect(CALLS.length).toBeGreaterThanOrEqual(14)
    expect(CALLS[0].phaseId).toBe('phase0')
    expect(CALLS[CALLS.length - 1].phaseId).toBe('phase7')
  })

  it('executes phases in the documented order, including the conditional 4c gate', () => {
    expect(CALLS.map((c) => phaseLabel(c.phaseId))).toEqual([
      '0', '0.5', '1', '2', '2.5', '3', '4a', '4c', '4b', '4.5', '5a', '5b', '6', '7',
    ])
  })

  it('dispatches exactly one phase conditionally, and it is 4c', () => {
    const conditional = CALLS.filter((c) => c.conditional).map((c) => phaseLabel(c.phaseId))
    expect(conditional).toEqual(['4c'])
  })

  it('runs 4.5 between 4b and 5a, not after phase 6', () => {
    const order = CALLS.map((c) => phaseLabel(c.phaseId))
    expect(order.indexOf('4.5')).toBeGreaterThan(order.indexOf('4b'))
    expect(order.indexOf('4.5')).toBeLessThan(order.indexOf('5a'))
    expect(order.indexOf('4.5')).toBeLessThan(order.indexOf('6'))
  })
})

describe('the run_phase parser sees phases in every shape run.sh could use', () => {
  // Guard against the parser silently narrowing again. Each snippet is a
  // plausible future edit to run.sh.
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
})

describe('SKILL.md phase table matches run.sh', () => {
  it('documents every executed phase, in execution order', () => {
    expect(DOCUMENTED).toEqual(CALLS.map((c) => phaseLabel(c.phaseId)))
  })

  it('marks the conditionally-dispatched phase as conditional', () => {
    const row = SKILL_MD.split('\n').find((l) => /^\|\s*4c\s*\|/.test(l))
    expect(row).toBeTruthy()
    expect(row).toMatch(/conditional|exhaustive draft only/i)
  })

  it('names run.sh as the authority so the next reader knows which file wins', () => {
    expect(SKILL_MD).toMatch(/run\.sh` is the phase-order authority|phase-order authority/i)
  })
})
