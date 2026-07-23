// Task 3: the phase-3 prompt must demand the structured risk-vector contract —
// the two Markdown sections, the aligned JSON risk_vectors[], the seven kinds,
// the category-only prohibition, semantic-id stability + id_migrations, the
// candidate coordinate universe (N/A needs positive evidence; silence -> one P3
// presence smoke per platform family), and the mode-state bank consultation.
import { describe, it, expect, afterEach } from 'vitest'
import { mkdtempSync, mkdirSync, writeFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { buildPhase3Description } from '../../lib/phaseDescriptions/phase3.mjs'

let toCleanup = []
afterEach(() => {
  while (toCleanup.length) rmSync(toCleanup.pop(), { recursive: true, force: true })
})

function makeRunDir(featureId) {
  const dir = mkdtempSync(join(tmpdir(), 'phase3-risk-prompt-'))
  mkdirSync(join(dir, 'context'), { recursive: true })
  writeFileSync(join(dir, 'task.json'), JSON.stringify({ feature_id: featureId }))
  toCleanup.push(dir)
  return dir
}

describe('phase3 prompt — risk-vector contract (Task 3)', () => {
  const prompt = buildPhase3Description('FEAT-R', makeRunDir('FEAT-R'), { feature_id: 'FEAT-R' })

  it('requires the two risk sections in the Markdown ledger and aligned risk_vectors[] in the JSON', () => {
    expect(prompt).toContain('## Change Impact Inventory')
    expect(prompt).toContain('## Risk Interaction Matrix')
    expect(prompt).toContain('risk_vectors')
    expect(prompt).toContain('id_migrations')
  })

  it('pins the seven risk-vector kinds', () => {
    for (const kind of ['state-transition', 'boundary', 'option-membership', 'shared-dependency', 'platform', 'persistence', 'negative-visibility']) {
      expect(prompt, kind).toContain(kind)
    }
  })

  it('derives interactions from Jira defects, design matrices, and the github traceability columns', () => {
    expect(prompt).toContain('github_traceability_${featureId}.md')
    expect(prompt).toContain('changed_condition')
    expect(prompt).toContain('shared_consumers')
    expect(prompt).toMatch(/platform branch/i)
  })

  it('forbids category-only rows with the canonical example', () => {
    expect(prompt).toMatch(/category-only/i)
    expect(prompt).toContain('test sorting regression')
    expect(prompt).toMatch(/precondition/)
  })

  it('explains semantic-id stability with display-only ordinals', () => {
    expect(prompt).toMatch(/risk_<8-hex>|risk_[0-9a-f]{8}/)
    expect(prompt).toMatch(/display[- _]only/i)
  })

  it('pins the coordinate-universe rules: N/A needs positive evidence; silence -> one P3 presence smoke per family', () => {
    expect(prompt).toMatch(/positive evidence/i)
    expect(prompt).toMatch(/presence smoke/i)
    expect(prompt).toMatch(/platform family/i)
  })

  it('pins the Workstation route modeling and the mode-state bank', () => {
    expect(prompt).toContain('workstation_via_webstation')
    expect(prompt).toContain('workstation_native_editor')
    expect(prompt).toMatch(/mode-state bank/i)
  })
})
