import { describe, it, expect } from 'vitest'
import { stripDeadFixtures } from '../lib/stripDeadFixtures.mjs'

describe('stripDeadFixtures', () => {
  it('returns markdown unchanged when no Pre-Requisites section exists', () => {
    const md = '# Plan\n\n- EndToEnd\n    * scenario\n'
    const result = stripDeadFixtures(md)
    expect(result.markdown).toBe(md)
    expect(result.stripped).toEqual([])
  })

  it('returns markdown unchanged when all declared fixtures are referenced', () => {
    const md = `## Pre-Requisites

### Reports
| Name | Shape | Purpose |
| --- | --- | --- |
| RPT_A | grid | exercise X |

- EndToEnd
    * scenario
        - Open RPT_A
`
    const result = stripDeadFixtures(md)
    expect(result.stripped).toEqual([])
    expect(result.markdown).toBe(md)
  })

  it('strips a single dead fixture row and reports it', () => {
    const md = `## Pre-Requisites

### Reports
| Name | Shape | Purpose |
| --- | --- | --- |
| RPT_Used | grid | used in scenario |
| RPT_Dead | grid | never referenced |

- EndToEnd
    * scenario
        - Open RPT_Used
`
    const result = stripDeadFixtures(md)
    expect(result.stripped).toEqual(['RPT_Dead'])
    expect(result.markdown).toContain('| RPT_Used |')
    expect(result.markdown).not.toContain('| RPT_Dead |')
  })

  it('strips all of the BCIN-7624 dead fixtures (13 fixtures)', () => {
    const md = `## Pre-Requisites

### Reports
| Name | Shape | Purpose |
| --- | --- | --- |
| RPT_NoFilter | grid | dead |
| RPT_WithAttributeFilter_Root | grid | dead |
| RPT_WithNestedFilter | grid | dead |

### Hierarchies
| Name | Shape | Purpose |
| --- | --- | --- |
| HIER_Geography | hierarchy | dead |
| HIER_Time | hierarchy | dead |
| HIER_System | hierarchy | dead |

### Attributes
| Name | Shape | Purpose |
| --- | --- | --- |
| ATTR_LargeElementCount | attribute | dead |
| ATTR_Datetime | attribute | dead |
| ATTR_LeafOnly | attribute | dead |
| ATTR_Locked | attribute | dead |

### Users
| Name | Shape | Purpose |
| --- | --- | --- |
| USR_Editor | user | dead |
| USR_NoHierarchyAccess | user | dead |
| USR_Viewer | user | dead |

- EndToEnd
    * scenario
        - Browse to filter
`
    const result = stripDeadFixtures(md)
    expect(result.stripped.sort()).toEqual([
      'ATTR_Datetime', 'ATTR_LargeElementCount', 'ATTR_LeafOnly', 'ATTR_Locked',
      'HIER_Geography', 'HIER_System', 'HIER_Time',
      'RPT_NoFilter', 'RPT_WithAttributeFilter_Root', 'RPT_WithNestedFilter',
      'USR_Editor', 'USR_NoHierarchyAccess', 'USR_Viewer',
    ])
    for (const fixture of result.stripped) {
      expect(result.markdown).not.toContain(`| ${fixture} |`)
    }
  })

  it('leaves Form B (No additional fixtures required) untouched', () => {
    const md = `## Pre-Requisites

> No additional fixtures required — exercises existing project objects.

- EndToEnd
    * scenario
        - Run it
`
    const result = stripDeadFixtures(md)
    expect(result.stripped).toEqual([])
    expect(result.markdown).toBe(md)
  })

  it('does not remove fixtures referenced inside the Pre-Requisites section itself', () => {
    // A fixture might be referenced in another fixture's "Purpose" column — that
    // should NOT count as a real reference; the gate is downstream scenarios.
    const md = `## Pre-Requisites

### Reports
| Name | Shape | Purpose |
| --- | --- | --- |
| RPT_A | grid | linked to RPT_B for inheritance |
| RPT_B | grid | parent for RPT_A |

- EndToEnd
    * scenario
        - Open RPT_A
`
    const result = stripDeadFixtures(md)
    expect(result.stripped).toEqual(['RPT_B'])
    expect(result.markdown).not.toContain('| RPT_B |')
  })
})
