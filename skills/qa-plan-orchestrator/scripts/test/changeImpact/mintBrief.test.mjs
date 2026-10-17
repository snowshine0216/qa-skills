import { describe, expect, it } from 'vitest'
import { renderMintBrief } from '../../lib/changeImpact/mintBrief.mjs'

describe('renderMintBrief', () => {
  it('allows one concrete scenario to cover multiple minted atoms', () => {
    const brief = renderMintBrief([
      { change_id: 'PR-1', kind: 'collapsed-transition', subject: 'save selection', mint: 'state_transition' },
      { change_id: 'PR-1', kind: 'unbound-oracle', subject: 'saved filter content', mint: 'regression_oracle' },
    ])

    expect(brief).toMatch(/bind.*existing.*behavior/i)
    expect(brief).toMatch(/multiple.*atoms.*one.*scenario/i)
    expect(brief).toMatch(/standalone.*distinct.*trigger.*oracle/i)
    expect(brief).not.toMatch(/covering.*scenario.*for each minted atom/i)
  })
})

it('keeps captured atoms informational alongside exact reviewed row scope before drafting',async()=>{
 const {changeFixture}=await import('../spineEvidence/fixtures/projectionFixture.mjs')
 const x=changeFixture();const brief=renderMintBrief(x.sourceContext.atoms,{sourceContext:x.sourceContext})
 expect(brief).toContain(JSON.stringify(x.sourceContext.atoms[0]))
 expect(brief).toContain('coordinate_exclusions')
 expect(brief).toContain('not UI requirements or coverage proof')
 expect(brief).not.toContain('[source-accounted]')
})
