// skills/qa-plan-orchestrator/scripts/test/parseRemovedInjectionsHints.test.mjs
import { describe, it, expect } from 'vitest'
import { parseRemovedInjectionsHints } from '../../lib/xfAudit/xfReconciliation.mjs'

describe('parseRemovedInjectionsHints (AC-REC-9, AC-T-4)', () => {
  it('returns [] when the section is absent', () => {
    expect(parseRemovedInjectionsHints('# Just some markdown\n\nNothing special.')).toEqual([])
  })

  it('returns [] for null/undefined/empty input', () => {
    expect(parseRemovedInjectionsHints(null)).toEqual([])
    expect(parseRemovedInjectionsHints(undefined)).toEqual([])
    expect(parseRemovedInjectionsHints('')).toEqual([])
  })

  it('parses a ## Removed XF Injections section with three bullets', () => {
    const md = `
## Final Disposition
- accept

## Removed XF Injections
- [XF-foo] — reason A
- [XF-bar]: reason B
- [XF-baz_qux_1] - reason C
`
    const out = parseRemovedInjectionsHints(md)
    expect(out).toEqual([
      { pattern_id: 'foo', reason: 'reason A' },
      { pattern_id: 'bar', reason: 'reason B' },
      { pattern_id: 'baz_qux_1', reason: 'reason C' },
    ])
  })

  it('parses ### heading level too', () => {
    const md = `### Removed XF Injections\n- [XF-foo] — r1\n`
    const out = parseRemovedInjectionsHints(md)
    expect(out).toEqual([{ pattern_id: 'foo', reason: 'r1' }])
  })

  it('bullet without a trailing reason yields reason: null', () => {
    const md = `## Removed XF Injections\n- [XF-foo]\n- [XF-bar]   \n`
    const out = parseRemovedInjectionsHints(md)
    expect(out).toEqual([
      { pattern_id: 'foo', reason: null },
      { pattern_id: 'bar', reason: null },
    ])
  })

  it('stops at the next same-or-higher-level heading', () => {
    const md = `## Removed XF Injections\n- [XF-foo] — r1\n\n## Other\n- [XF-bar] — should not parse\n`
    const out = parseRemovedInjectionsHints(md)
    expect(out).toEqual([{ pattern_id: 'foo', reason: 'r1' }])
  })

  it('ignores non-bullet lines inside the section', () => {
    const md = `## Removed XF Injections\nSome prose.\n- [XF-foo] — r1\n`
    expect(parseRemovedInjectionsHints(md)).toEqual([{ pattern_id: 'foo', reason: 'r1' }])
  })
})
