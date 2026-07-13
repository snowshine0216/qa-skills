import { describe, it, expect } from 'vitest'
import {
  normalize,
  splitLeaf,
  decomposeDimensionId,
  parseIteratesDeclarations,
  accountIteratesLines,
  computeRepeatedBranches,
  loadGoldenLeaves,
  creditByDeclaration,
  normalizeField,
  extractPlanHeaderFields,
  urlHostInValue,
  creditByHeader,
  unionCredits,
  filterResidual,
  assembleSplitRecall,
  pendingRecall,
  intersectJudgeVerdicts,
} from '../lib/goldenOracle.mjs'

describe('normalize (D4)', () => {
  it('lowercases, collapses whitespace/hyphen runs to one space, trims', () => {
    expect(normalize('  Metric-Data  Type ')).toBe('metric data type')
    expect(normalize('metric-data-type')).toBe('metric data type')
    expect(normalize('Big   Decimal')).toBe('big decimal')
    expect(normalize(null)).toBe('')
  })
})

describe('splitLeaf', () => {
  it('splits a path-qualified leaf into value / dimSeg / ancestors / firstSegment', () => {
    expect(splitLeaf('Sort Rows > metric data type > Integer')).toEqual({
      value: 'Integer',
      dimSeg: 'metric data type',
      ancestors: ['Sort Rows'],
      firstSegment: 'Sort Rows',
    })
    expect(splitLeaf('Sort Columns [F] > Sort by metric > metric data type > Integer')).toEqual({
      value: 'Integer',
      dimSeg: 'metric data type',
      ancestors: ['Sort Columns [F]', 'Sort by metric'],
      firstSegment: 'Sort Columns [F]',
    })
  })

  it('reports dimSeg null and empty ancestors for a single-segment leaf', () => {
    expect(splitLeaf('Solo')).toEqual({ value: 'Solo', dimSeg: null, ancestors: [], firstSegment: 'Solo' })
  })
})

describe('decomposeDimensionId', () => {
  it('strips a recognized axis suffix into { base, axis }', () => {
    expect(decomposeDimensionId('metric-data-type-rows')).toEqual({ base: 'metric-data-type', axis: 'rows' })
    expect(decomposeDimensionId('metric-data-type-columns')).toEqual({ base: 'metric-data-type', axis: 'columns' })
  })

  it('returns axis null for an id with no recognized suffix', () => {
    expect(decomposeDimensionId('metric-data-type')).toEqual({ base: 'metric-data-type', axis: null })
    expect(decomposeDimensionId('chart-type')).toEqual({ base: 'chart-type', axis: null })
  })
})

describe('parseIteratesDeclarations', () => {
  it('parses one record per Iterates line with decomposed id, trimmed values, and verbatim line', () => {
    const plan = [
      '        - Iterates: metric-data-type-rows = Integer; Long; Float',
      '        * Iterates: chart-type = Bar; Line',
      '        - Applies to: Report-Grid/consumption',
      '        - some other bullet',
    ].join('\n')
    expect(parseIteratesDeclarations(plan)).toEqual([
      { base: 'metric-data-type', axis: 'rows', values: ['Integer', 'Long', 'Float'], line: '- Iterates: metric-data-type-rows = Integer; Long; Float' },
      { base: 'chart-type', axis: null, values: ['Bar', 'Line'], line: '* Iterates: chart-type = Bar; Line' },
    ])
  })

  it('returns [] when there are no Iterates lines', () => {
    expect(parseIteratesDeclarations('* <P1> a scenario\n- Applies to: X/y')).toEqual([])
  })
})

describe('accountIteratesLines (fix round 1 finding 4)', () => {
  it('counts seen/parsed and records the verbatim rejected near-miss lines', () => {
    const plan = [
      '        - Iterates: metric-data-type-rows = Integer; Long',
      '        - Iterates: chart-type Bar; Line', // near-miss: missing =
      '        - Applies to: Report-Grid/consumption',
    ].join('\n')
    expect(accountIteratesLines(plan)).toEqual({
      iterates_lines_seen: 2,
      parsed: 1,
      rejected: ['- Iterates: chart-type Bar; Line'],
    })
  })

  it('returns zeros (not silence) for a plan with no Iterates lines', () => {
    expect(accountIteratesLines('* <P1> a scenario')).toEqual({
      iterates_lines_seen: 0,
      parsed: 0,
      rejected: [],
    })
  })
})

describe('computeRepeatedBranches (fixtures)', () => {
  it('flags a name appearing under two distinct ancestor contexts; excludes single-context names', () => {
    const leaves = [
      'Sort Rows > metric data type > Integer',
      'Sort Columns > Sort by metric > metric data type > Integer',
      'Sort Rows > objects type > attribute',
    ]
    const branches = computeRepeatedBranches(leaves)
    expect(branches).toContain('metric data type') // contexts: sort rows / sort columns > sort by metric
    // Fix round 1 finding 2: full-chain contexts — 'integer' sits under two
    // DIFFERENT ancestor chains, so it IS flagged (RD-Q8-safe: a value name in
    // the binding set can only refuse, never mint — it is never a dimSeg).
    expect(branches).toContain('integer')
    expect(branches).not.toContain('attribute')  // single context: sort rows > objects type
    expect(branches).not.toContain('sort rows')  // context always the sentinel root
  })

  it('normalizes names (a hyphen collapses to a space)', () => {
    const leaves = [
      'A > multi-form > x',
      'B > multi-form > y',
    ]
    expect(computeRepeatedBranches(leaves)).toContain('multi form')
  })

  // Fix round 1 finding 2: binding must be DEPTH-AGNOSTIC over full ancestor
  // chains — a name repeated with the SAME immediate parent under two different
  // axis contexts was invisible to immediate-parent-only detection.
  it('flags a name repeated at the same immediate parent under two different ancestor contexts', () => {
    const leaves = [
      'Sort Rows > grid structure > attr in row, metric in col > both attr and metric in col > metric on top [S]',
      'Sort Columns [F] > Sort by metric > grid structure > attr in row, metric in col > both attr and metric in col > metric on top [S]',
    ]
    expect(computeRepeatedBranches(leaves)).toContain('both attr and metric in col')
  })
})

describe('computeRepeatedBranches (real BCIN-8337 golden)', () => {
  it('includes the metric-data-type and multi-form matrix branches, excludes single-context names', async () => {
    const branches = computeRepeatedBranches(await loadGoldenLeaves('BCIN-8337'))
    expect(branches).toContain('metric data type')
    expect(branches).toContain('multi form')
    expect(branches).toContain('both attr and metric in col') // finding 2: repeated across both axes at misaligned depth
    expect(branches).not.toContain('derived attribute') // single context: sort rows > objects type > attribute
  })

  it('REGRESSION (finding 2, real leaves 4-6/39-41): a suffix-less declaration on the cross-axis-repeated dimension is refused everywhere', async () => {
    const leaves = await loadGoldenLeaves('BCIN-8337')
    const branches = computeRepeatedBranches(leaves)
    const plan = '        - Iterates: both-attr-and-metric-in-col = metric on top [S]; metric in middle [S]; metric on bottom [S]'
    // Before the fix this credited all 6 leaves (4-6 under Sort Rows AND 39-41
    // under Sort Columns [F]); the binding refusal must push all 6 to the judge.
    expect(creditByDeclaration(leaves, plan, branches)).toEqual([])
    const residual = filterResidual(leaves, creditByDeclaration(leaves, plan, branches))
    expect(residual).toContain('Sort Rows > grid structure > attr in row, metric in col > both attr and metric in col > metric on top [S]')
    expect(residual).toContain('Sort Columns [F] > Sort by metric > grid structure > attr in row, metric in col > both attr and metric in col > metric on top [S]')
  })

  // Fix round 1 finding 6 (pin): multi-form is a binding matrix name (a value
  // under Sort Rows > objects type > attribute AND a dimension under
  // Sort Columns [F] > Sort by attr), so a suffix-less declaration on it is
  // ALWAYS refused and its 2 real dimension leaves always fall to the judge.
  it('PIN (finding 6): a suffix-less multi-form declaration is always refused; its 2 real leaves fall to the judge', async () => {
    const leaves = await loadGoldenLeaves('BCIN-8337')
    const branches = computeRepeatedBranches(leaves)
    expect(branches).toContain('multi form')
    const plan = '        - Iterates: multi-form = library; developer'
    const credits = creditByDeclaration(leaves, plan, branches)
    expect(credits).toEqual([])
    const residual = filterResidual(leaves, credits)
    expect(residual).toContain('Sort Columns [F] > Sort by attr > multi-form > library')
    expect(residual).toContain('Sort Columns [F] > Sort by attr > multi-form > developer')
  })
})

const ROW_LEAF = 'Sort Rows > metric data type > Integer'
const COL_LEAF = 'Sort Columns [F] > Sort by metric > metric data type > Integer'
const BINDING = ['metric data type'] // the only binding name these fixtures need

describe('creditByDeclaration (criteria 1-3)', () => {
  it('AC1: credits a golden leaf from a matching per-axis Iterates line, with verbatim evidence', () => {
    const plan = '        - Iterates: metric-data-type-rows = Integer; Long'
    const credits = creditByDeclaration([ROW_LEAF], plan, BINDING)
    expect(credits).toEqual([{
      leaf: ROW_LEAF,
      verdict: 'covered',
      evidence: '- Iterates: metric-data-type-rows = Integer; Long',
      credited_by: 'declaration-expansion',
    }])
  })

  it('AC2: refuses a wrong-dimension near-miss (dimension segment mismatch)', () => {
    const plan = '        - Iterates: grid-metric-position-rows = Integer'
    expect(creditByDeclaration([ROW_LEAF], plan, BINDING)).toEqual([])
  })

  it('AC3: refuses a wrong-binding-ancestor near-miss (axis rows absent from a columns leaf)', () => {
    const plan = '        - Iterates: metric-data-type-rows = Integer'
    expect(creditByDeclaration([COL_LEAF], plan, BINDING)).toEqual([])
  })

  it('AC3: refuses a non-axis id on a binding matrix dimension (axis null)', () => {
    const plan = '        - Iterates: metric-data-type = Integer'
    expect(creditByDeclaration([ROW_LEAF, COL_LEAF], plan, BINDING)).toEqual([])
  })

  it('credits a non-binding dimension on any path (no axis constraint)', () => {
    const leaf = 'Some Branch > chart type > Bar'
    const plan = '        - Iterates: chart-type = Bar; Line'
    const credits = creditByDeclaration([leaf], plan, []) // 'chart type' not binding
    expect(credits.map((c) => c.leaf)).toEqual([leaf])
  })
})

describe('creditByDeclaration (real BCIN-8337 golden: metric-data-type 10/10 both axes)', () => {
  const ALL10 = 'Integer; Long; Float; Double; Big Decimal; Date; DateTime; Time; Text; HTML'
  it('credits all 10 row-axis and all 10 column-axis metric-data-type leaves when both axes are declared', async () => {
    const leaves = await loadGoldenLeaves('BCIN-8337')
    const branches = computeRepeatedBranches(leaves)
    const plan = [
      `        - Iterates: metric-data-type-rows = ${ALL10}`,
      `        - Iterates: metric-data-type-columns = ${ALL10}`,
    ].join('\n')
    const credits = creditByDeclaration(leaves, plan, branches)
    const rows = credits.filter((c) => c.leaf.startsWith('Sort Rows > metric data type >'))
    const cols = credits.filter((c) => c.leaf.startsWith('Sort Columns [F] > Sort by metric > metric data type >'))
    expect(rows).toHaveLength(10)
    expect(cols).toHaveLength(10)
    expect(credits).toHaveLength(20)
    expect(credits.every((c) => c.credited_by === 'declaration-expansion')).toBe(true)
  })

  it('a rows-only declaration credits only the 10 row-axis leaves (columns leaves fall to the judge)', async () => {
    const leaves = await loadGoldenLeaves('BCIN-8337')
    const branches = computeRepeatedBranches(leaves)
    const plan = `        - Iterates: metric-data-type-rows = ${ALL10}`
    const credits = creditByDeclaration(leaves, plan, branches)
    expect(credits).toHaveLength(10)
    expect(credits.every((c) => c.leaf.startsWith('Sort Rows > metric data type >'))).toBe(true)
  })
})

describe('normalizeField', () => {
  it('collapses non-alphanumeric runs so "UX / Figma" keys to "ux figma"', () => {
    expect(normalizeField('UX / Figma')).toBe('ux figma')
    expect(normalizeField('Design Document')).toBe('design document')
    expect(normalizeField('Feature ID')).toBe('feature id')
  })
})

describe('extractPlanHeaderFields', () => {
  it('keys two-cell rows by normalizeField; skips separators, the "Field" header, and 3-column tables', () => {
    const md = [
      '| Field | Value |',
      '| --- | --- |',
      '| UX / Figma | https://www.figma.com/design/x?node-id=1-2 |',
      '| Fixture | Shape | Purpose |',
    ].join('\n')
    const fields = extractPlanHeaderFields(md)
    expect(fields.get('ux figma').value).toBe('https://www.figma.com/design/x?node-id=1-2')
    expect(fields.get('ux figma').row).toBe('| UX / Figma | https://www.figma.com/design/x?node-id=1-2 |')
    expect(fields.has('field')).toBe(false)
    expect(fields.has('fixture')).toBe(false) // 3-column row skipped
  })
})

describe('urlHostInValue (non-throwing, RD-Q10)', () => {
  it('returns the host of a bare or markdown-wrapped http(s) URL', () => {
    expect(urlHostInValue('https://www.figma.com/design/x?node-id=1-2&t=z')).toBe('www.figma.com')
    expect(urlHostInValue('[https://microstrategy.atlassian.net/wiki/x](https://microstrategy.atlassian.net/wiki/x)'))
      .toBe('microstrategy.atlassian.net')
  })
  it('returns null (never throws) for a non-URL value', () => {
    expect(urlHostInValue('not a url')).toBeNull()
    expect(urlHostInValue('')).toBeNull()
    expect(urlHostInValue(null)).toBeNull()
  })
})

const FIGMA = 'https://www.figma.com/design/6LPtH1nTu6VtmdencRGPLu/x?node-id=75-1000&t=abc'
const WIKI = 'https://microstrategy.atlassian.net/wiki/x'

describe('creditByHeader (real BCIN-8337 golden: 2 URL leaves, criterion 5)', () => {
  it('credits both URL leaves by host equality (figma node-id/t differ but host matches)', async () => {
    const leaves = await loadGoldenLeaves('BCIN-8337')
    const header = [
      '| Field | Value |',
      '| --- | --- |',
      `| UX / Figma | ${FIGMA} |`,
      `| Design Document | [${WIKI}](${WIKI}) |`,
    ].join('\n')
    const credits = creditByHeader(leaves, header)
    expect(credits.map((c) => c.credited_by).sort())
      .toEqual(['header-design-doc-evidence', 'header-ux-evidence'])
    const ux = credits.find((c) => c.credited_by === 'header-ux-evidence')
    expect(ux.leaf.startsWith('UX design > https://www.figma.com/design')).toBe(true)
    expect(ux.evidence).toBe(`| UX / Figma | ${FIGMA} |`)
  })

  it('leaves both leaves to the judge when the rows are absent', async () => {
    const leaves = await loadGoldenLeaves('BCIN-8337')
    expect(creditByHeader(leaves, '| Field | Value |\n| Feature ID | BCIN-8337 |')).toEqual([])
  })

  it('leaves both leaves to the judge (no throw) when the rows are present but not URLs', async () => {
    const leaves = await loadGoldenLeaves('BCIN-8337')
    const header = '| UX / Figma | not a url |\n| Design Document | also not a url |'
    expect(creditByHeader(leaves, header)).toEqual([])
  })
})

describe('unionCredits / filterResidual (multiset, fix round 1 finding 1)', () => {
  it('dedups credit records per golden occurrence (first wins) and computes the residual set difference', () => {
    const golden = ['X', 'Y', 'Z']
    const a = [{ leaf: 'X', credited_by: 'declaration-expansion' }]
    const b = [{ leaf: 'X', credited_by: 'header-ux-evidence' }, { leaf: 'Y', credited_by: 'header-ux-evidence' }]
    const union = unionCredits(golden, a, b)
    expect(union.map((c) => c.leaf)).toEqual(['X', 'Y'])
    expect(union[0].credited_by).toBe('declaration-expansion') // first wins
    expect(filterResidual(golden, union)).toEqual(['Z'])
  })

  it('keeps one credit record per duplicated-golden occurrence; each credit consumes exactly one occurrence', () => {
    const golden = ['X', 'X', 'Y']
    const decl = [
      { leaf: 'X', credited_by: 'declaration-expansion' },
      { leaf: 'X', credited_by: 'declaration-expansion' },
    ]
    const header = [{ leaf: 'X', credited_by: 'header-ux-evidence' }]
    const union = unionCredits(golden, decl, header)
    // 2 occurrences of X exist; both declaration records kept, header's 3rd dropped
    expect(union.map((c) => c.leaf)).toEqual(['X', 'X'])
    expect(union.every((c) => c.credited_by === 'declaration-expansion')).toBe(true)
    expect(filterResidual(golden, union)).toEqual(['Y'])
    // a single credit consumes ONE occurrence — the duplicate stays residual for the judge
    expect(filterResidual(golden, [decl[0]])).toEqual(['X', 'Y'])
  })

  it('end-to-end duplicated-leaf fixture: dup occurrences are each credited or judged; the denominator stays intact', () => {
    const golden = ['A > dim > V', 'A > dim > V', 'B > other > W']
    const plan = '        - Iterates: dim = V'
    const credits = unionCredits(golden, creditByDeclaration(golden, plan, []))
    expect(credits).toHaveLength(2) // both occurrences credited independently
    const residual = filterResidual(golden, credits)
    expect(residual).toEqual(['B > other > W'])
    const out = assembleSplitRecall({
      total: golden.length,
      deterministicCredits: credits,
      judgeVerdicts: [{ leaf: 'B > other > W', verdict: 'missed', evidence: '' }],
    })
    expect(out.recall.total_golden_leaves).toBe(3)
    expect(out.recall.deterministic_covered).toBe(2)
    expect(out.recall.residual_count).toBe(1)
    expect(out.leafCountMismatch).toBe(false)
  })
})

describe('intersectJudgeVerdicts (fix round 1 finding 3)', () => {
  it('keeps verdicts for residual leaves; drops + names out-of-residual verdicts (multiset-aware)', () => {
    const residual = ['A', 'B', 'B']
    const verdicts = [
      { leaf: 'A', verdict: 'covered', evidence: 'q' },
      { leaf: 'STRAY', verdict: 'covered', evidence: 'echoed rubric example' },
      { leaf: 'B', verdict: 'missed', evidence: '' },
      { leaf: 'B', verdict: 'missed', evidence: '' },
      { leaf: 'B', verdict: 'covered', evidence: 'third B — only two occurrences exist' },
    ]
    const { verdicts: kept, dropped } = intersectJudgeVerdicts(verdicts, residual)
    expect(kept.map((v) => v.leaf)).toEqual(['A', 'B', 'B'])
    expect(dropped).toEqual(['STRAY', 'B'])
  })

  it('keeps everything and drops nothing when all verdicts are in the residual', () => {
    const { verdicts: kept, dropped } = intersectJudgeVerdicts(
      [{ leaf: 'A', verdict: 'missed', evidence: '' }],
      ['A'],
    )
    expect(kept).toHaveLength(1)
    expect(dropped).toEqual([])
  })
})

describe('assembleSplitRecall (RD-Q6/Q7)', () => {
  it('splits recall into deterministic / judge / combined over the full golden and re-bases leafCountMismatch to the residual', () => {
    const deterministicCredits = [
      { leaf: 'A', verdict: 'covered', evidence: 'd', credited_by: 'declaration-expansion' },
      { leaf: 'B', verdict: 'covered', evidence: 'd', credited_by: 'declaration-expansion' },
    ]
    const judgeVerdicts = [
      { leaf: 'C', verdict: 'covered', evidence: 'q' },
      { leaf: 'D', verdict: 'missed', evidence: '' },
    ]
    const out = assembleSplitRecall({ total: 4, deterministicCredits, judgeVerdicts })
    expect(out.recall).toEqual({
      total_golden_leaves: 4,
      deterministic_covered: 2,
      judge_covered: 1,
      residual_count: 2,
      deterministic: 0.5,
      judge: 0.25,
      combined: 0.75,
    })
    expect(out.perLeaf.map((l) => l.leaf)).toEqual(['A', 'B', 'C', 'D'])
    expect(out.leafCountMismatch).toBe(false) // judgeVerdicts.length (2) === residual_count (2)
  })

  it('flags leafCountMismatch when the judge returns fewer verdicts than the residual', () => {
    const out = assembleSplitRecall({
      total: 4,
      deterministicCredits: [{ leaf: 'A', verdict: 'covered', evidence: 'd', credited_by: 'declaration-expansion' }],
      judgeVerdicts: [{ leaf: 'C', verdict: 'covered', evidence: 'q' }], // residual_count is 3
    })
    expect(out.recall.residual_count).toBe(3)
    expect(out.leafCountMismatch).toBe(true)
  })
})

describe('pendingRecall (RD-Q5)', () => {
  it('populates the deterministic leg and leaves judge/judge_covered/combined null', () => {
    const deterministicCredits = [{ leaf: 'A', verdict: 'covered', evidence: 'd', credited_by: 'declaration-expansion' }]
    expect(pendingRecall({ total: 4, deterministicCredits })).toEqual({
      total_golden_leaves: 4,
      deterministic_covered: 1,
      residual_count: 3,
      deterministic: 0.25,
      judge: null,
      judge_covered: null,
      combined: null,
    })
  })

  it('is a zero-deterministic object (not null) when nothing is credited', () => {
    expect(pendingRecall({ total: 96, deterministicCredits: [] })).toEqual({
      total_golden_leaves: 96,
      deterministic_covered: 0,
      residual_count: 96,
      deterministic: 0,
      judge: null,
      judge_covered: null,
      combined: null,
    })
  })
})
