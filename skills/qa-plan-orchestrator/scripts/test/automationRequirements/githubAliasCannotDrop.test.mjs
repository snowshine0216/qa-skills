import { readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'
import { projectFromPlan } from '../../lib/automationRequirements/projectFromPlan.mjs'

const LIB = join(dirname(fileURLToPath(import.meta.url)), '../../lib/automationRequirements')
const PLAN = `FEAT-1 Library browser coverage

- Catalog consumption
    - Open
        * <P1> First-open consumption shows a stamp
            - Applies to: Library-Report/consumption
                - Open the catalog item the first time
                    - The stamp is a valid timestamp
- Catalog authoring
    - Edit
        * <P1> Authoring filter alteration
            - Applies to: Library-Report/authoring
                - Alter a filter in authoring
                    - The grid changes and the stamp stays a valid timestamp
`

const productionSource = () => [
  'projectFromPlan.mjs',
  'requirementFromScenario.mjs',
  'disposition.mjs',
  'validate.mjs',
  'validateRequirement.mjs',
  'schema.mjs',
  'registry.mjs',
  'emission.mjs',
].map((name) => readFileSync(join(LIB, name), 'utf8')).join('\n')

describe('GitHub aliases and CIF OOS cannot drop Library browser scenarios', () => {
  it('projectFromPlan has no cifFindings parameter and ignores extra OOS rows', () => {
    // The projector reads only the reviewed plan. There is no cifFindings or
    // GitHub-row argument, so an out-of-scope Change-impact alias cannot erase
    // Library authoring or consumption coverage that still exists in the plan.
    expect(projectFromPlan.toString()).not.toMatch(/cifFindings|githubRows|mintE2eRows/)
    const sidecar = projectFromPlan({
      featureId: 'FEAT-1',
      planText: PLAN,
      cifFindings: [{
        change_id: 'CHG-1',
        surface: 'Library 26.09',
        mode: 'authoring',
        skip: 'out of scope',
      }],
      githubRows: [{ surfaces: 'Library 26.09', state: 'open' }],
      mintE2eRows: () => [],
    })
    const kindsByTitle = Object.fromEntries(
      sidecar.requirements.map((row) => [row.source.title, row.disposition.kind]),
    )
    expect(kindsByTitle['First-open consumption shows a stamp']).toBe('e2e_candidate')
    expect(kindsByTitle['Authoring filter alteration']).toBe('e2e_candidate')
    expect(sidecar.requirements.map((row) => row.targets.map((target) => target.mode)).flat())
      .toEqual(expect.arrayContaining(['consumption', 'authoring']))
  })

  it('does not import mintE2eRows or parseFindings', () => {
    const source = productionSource()
    expect(source).not.toMatch(/mintE2eRows/)
    expect(source).not.toMatch(/parseFindings/)
  })
})
