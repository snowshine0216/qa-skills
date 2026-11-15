import { describe, expect, it } from 'vitest'
import { hasVerdictWords, sectionVerdicts } from '../../../lib/readers/grok/handSections.mjs'

// Section-style hand reports seen 2026-11-15 (trimmed, no credentials).
const cases = `# Hand-repro report — ReportEditor daily review 2026-11-10 (four NEW cases)

## Environment
| Field | Value |
|---|---|
| Library | 11.6 |

## Case 1 — TC85101 Prompt #1126 — **PASS SCRIPT** (2/2)
Steps …

## Case 2 — TC85100_3 Subset #1163 — **INCONCLUSIVE** (default-tab presentation; 2/2)
Steps …
`

const verdictLine = `# HAND-REPORT — visual order (2026-11-09)

## Case 1 — BCIN-6585_02 Cost search-result order
- **Verdict:** **INCONCLUSIVE (baseline-drift candidate) — not FAIL PRODUCT**
`

const askTable = `# HAND-SCRIPT plans — 2026-10-29

## Ask 1 — BCED-7586_11 (SearchShortcuts #12)

| Field | Value |
| --- | --- |
| Classification | **SCRIPT** (real wait/auth) |
| Hand | **PASS** — footer includes \`Decision Tree\` |

## Parent → Review Bot (copy)
TC99999 mentioned in prose only.
`

const singleTc = `# HAND-REPORT — TC91429_03 (2026-11-06 afternoon)

## Observations
1. Icon displayed after hover.

## Classification

**SCRIPT** — info icon **not absent** by hand.
`

const verdictOf = (text) => sectionVerdicts(text).map(({ tc, verdict, fallbackReason }) => ({ tc, verdict, fallbackReason }))

describe('sectionVerdicts (pure)', () => {
  it('reads the verdict from a "Case N — TC … — **VERDICT**" heading', () => {
    expect(verdictOf(cases)).toEqual([
      { tc: 'TC85101', verdict: 'hand-pass', fallbackReason: null },
      { tc: 'TC85100_3', verdict: 'fallback', fallbackReason: 'inconclusive' },
    ])
  })

  it('reads a "**Verdict:**" line under the case heading', () => {
    expect(verdictOf(verdictLine)).toEqual([{ tc: 'BCIN-6585_02', verdict: 'fallback', fallbackReason: 'inconclusive' }])
  })

  it('reads Hand + Classification rows of a field table, ignoring TCs in prose sections', () => {
    expect(verdictOf(askTable)).toEqual([{ tc: 'BCED-7586_11', verdict: 'hand-pass', fallbackReason: null }])
  })

  it('a single-TC report takes its verdict from the "## Classification" section', () => {
    expect(verdictOf(singleTc)).toEqual([{ tc: 'TC91429_03', verdict: 'hand-pass', fallbackReason: null }])
  })

  it('reads an "### Overall verdict: **…**" heading nested under a single-TC report', () => {
    const text = '# HAND-REPORT — afternoon 2026-11-06 — TC86625_02\n\n## 1. Per-step results and overall verdict\n\n| Step | Verdict |\n|---|---|\n| 1 | **PASS** |\n\n### Overall verdict: **PASS SCRIPT**\n'
    expect(verdictOf(text)).toEqual([{ tc: 'TC86625_02', verdict: 'hand-pass', fallbackReason: null }])
  })

  it('a case heading without any verdict yields nothing (not a guess)', () => {
    expect(sectionVerdicts('# BCIN-7840_10 fresh-login addendum — 2026-11-10\n\n## Route A\nObserved a dialog.\n')).toEqual([])
  })
})

describe('hasVerdictWords (pure)', () => {
  it('is true only when a bold verdict token appears', () => {
    expect(hasVerdictWords('Result: **FAIL** on step 2')).toBe(true)
    expect(hasVerdictWords('## Diagnosis\n- TC1: real wait (+ PRODUCT/ENV suspicion)\n**No push / no PR.**')).toBe(false)
  })
})
