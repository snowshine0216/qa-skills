import { describe, it, expect } from 'vitest'
import { parseExplicitExclusions } from '../../lib/xfAudit/buildXfAuditorInputs.mjs'

describe('parseExplicitExclusions — AC-INPUTS-3', () => {
  it('extracts body of ## Explicit Exclusions up to next ##', () => {
    const md = `# Title\n\n## Explicit Exclusions\n- foo\n- bar\n\n## Next Section\nstuff\n`
    expect(parseExplicitExclusions(md)).toBe('- foo\n- bar\n')
  })

  it('returns null when no out-of-scope section present', () => {
    expect(parseExplicitExclusions('# Title\n\nNo sections\n')).toBeNull()
  })

  it('falls back to ## Out of Scope / Assumptions', () => {
    const md = `# Title\n\n## Out of Scope / Assumptions\n- alpha\n- beta\n\n## Other\n`
    expect(parseExplicitExclusions(md)).toBe('- alpha\n- beta\n')
  })

  it('first-match-wins: Explicit Exclusions preferred over Out of Scope / Assumptions', () => {
    const md = `## Explicit Exclusions\npreferred\n\n## Out of Scope / Assumptions\nfallback\n`
    expect(parseExplicitExclusions(md)).toBe('preferred\n')
  })

  it('captures body to end-of-file when section is last', () => {
    const md = `# Title\n\n## Explicit Exclusions\ntail content`
    expect(parseExplicitExclusions(md)).toBe('tail content')
  })
})
