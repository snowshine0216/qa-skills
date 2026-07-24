import { describe, it, expect } from 'vitest'
import { stripDeadFixtures } from '../../lib/qaPlanGrammar/stripDeadFixtures.mjs'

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

  it('strips the BCIN-7624 dead fixtures in mixed mode (at least one fixture referenced)', () => {
    // BCIN-7624 reproduction: 13 hallucinated fixture rows alongside a single
    // legitimately-referenced fixture. The stripper engages because some
    // scenarios still reference fixtures by ID — proving the plan is not in
    // pure role-description mode — and removes only the unreferenced rows.
    const md = `## Pre-Requisites

### Reports
| Name | Shape | Purpose |
| --- | --- | --- |
| RPT_Reference | grid | actually used |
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
        - Open RPT_Reference and browse to filter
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
    // RPT_Reference is preserved
    expect(result.markdown).toContain('| RPT_Reference |')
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

  // Regression: phase4a contract now tells agents to describe fixtures by
  // role rather than name in action steps. When the agent complies, the
  // scenario body contains zero fixture IDs — stripping every declared row
  // because of that would destroy legitimate setup data. Only strip when
  // the body references at least one fixture (i.e. ID-based plan), so we
  // can confidently treat unreferenced rows as dead.
  it('does not strip anything when the plan uses role-description (zero fixture IDs in body)', () => {
    const md = `## Pre-Requisites

### Reports
| Name | Shape | Purpose |
| --- | --- | --- |
| RPT_NoFilter | grid | exercises hierarchy expansion |
| RPT_WithFilter | grid | exercises pre-existing qualification |

### Users
| Name | Shape | Purpose |
| --- | --- | --- |
| USR_Editor | user | edit-mode entry point |

- EndToEnd
    * scenario
        - Open a report with no existing filters in edit mode as an editor user
            - Expand an attribute that has many child elements
`
    const result = stripDeadFixtures(md)
    expect(result.stripped).toEqual([])
    expect(result.markdown).toBe(md)
  })

  it('strips dead rows in mixed mode when SOME scenarios still reference fixtures by ID', () => {
    const md = `## Pre-Requisites

### Reports
| Name | Shape | Purpose |
| --- | --- | --- |
| RPT_Used | grid | linked in scenario |
| RPT_Dead | grid | never linked |

- EndToEnd
    * scenario
        - Open RPT_Used
`
    const result = stripDeadFixtures(md)
    expect(result.stripped).toEqual(['RPT_Dead'])
    expect(result.markdown).not.toContain('| RPT_Dead |')
  })
})

// Task 3 (checklist 4, upstream fixture capability grammar, fix B1/B2): a dead
// fixture's `Fixture:`/`Provides fixture capabilities:` annotation lines must be
// stripped together with its row; a live fixture's annotation lines must never
// be stripped. Association mirrors preRequisitesValidator/parseQaPlan: a
// `Fixture:` line names the fixture its own line and any following `Provides
// fixture capabilities:` lines belong to.
describe('stripDeadFixtures — capability annotation lines follow their row (Task 3, C4)', () => {
  it("strips a dead fixture's Fixture:/Provides fixture capabilities: annotation lines together with its row", () => {
    const md = `## Pre-Requisites

### Reports
| Name | Shape | Purpose |
| --- | --- | --- |
| RPT_Used | grid | used in scenario |
Fixture: RPT_Used
Provides fixture capabilities: column-axis
| RPT_Dead | grid | never referenced |
Fixture: RPT_Dead
Provides fixture capabilities: row-axis

- EndToEnd
    * scenario
        - Open RPT_Used
`
    const result = stripDeadFixtures(md)
    expect(result.stripped).toEqual(['RPT_Dead'])
    expect(result.markdown).not.toContain('| RPT_Dead |')
    expect(result.markdown).not.toContain('Fixture: RPT_Dead')
    expect(result.markdown).not.toContain('Provides fixture capabilities: row-axis')
    // The live fixture's row AND its annotation lines survive intact.
    expect(result.markdown).toContain('| RPT_Used |')
    expect(result.markdown).toContain('Fixture: RPT_Used')
    expect(result.markdown).toContain('Provides fixture capabilities: column-axis')
  })

  it("never strips a live fixture's annotation lines even when it is the only declared fixture", () => {
    const md = `## Pre-Requisites

### Reports
| Name | Shape | Purpose |
| --- | --- | --- |
| RPT_Live | grid | actively used |
Fixture: RPT_Live
Provides fixture capabilities: column-axis; axis-cardinality=2

- EndToEnd
    * scenario
        - Open RPT_Live
`
    const result = stripDeadFixtures(md)
    expect(result.stripped).toEqual([])
    expect(result.markdown).toBe(md)
  })
})
