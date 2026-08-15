import { mkdtemp, writeFile, mkdir, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
import { buildSinglePhaseAgent } from '../../lib/promptDrafting/phaseAgentBuilders.mjs'

const F = 'BCIN-8324'
const tempDirs = []

async function makeRun({ confluenceDesign = '', designContracts = null } = {}) {
  const runDir = await mkdtemp(join(tmpdir(), 'qa-plan-authoring-'))
  tempDirs.push(runDir)
  const ctx = join(runDir, 'context')
  await mkdir(ctx, { recursive: true })
  await writeFile(join(runDir, 'task.json'), JSON.stringify({ feature_id: F }), 'utf8')
  await writeFile(join(ctx, `artifact_lookup_${F}.md`), '# lookup\n', 'utf8')
  if (confluenceDesign) await writeFile(join(ctx, `confluence_design_${F}.md`), confluenceDesign, 'utf8')
  if (designContracts != null) await writeFile(join(ctx, `design_contracts_${F}.md`), designContracts, 'utf8')
  return runDir
}

afterEach(async () => {
  await Promise.all(tempDirs.splice(0).map((d) => rm(d, { recursive: true, force: true })))
})

describe('phase4a authoring prompt guards (Tier 2)', () => {
  it('item 4: lists implementation identifiers beyond the old 12-token cap in the do-not-use block', async () => {
    // 20 distinct camelCase identifiers in document order; the 20th was dropped by cap=12.
    const tokens = Array.from({ length: 20 }, (_, i) => `leak${String.fromCharCode(65 + i)}CamelIdent`)
    const confluenceDesign = tokens.map((t) => `- The ${t} flag controls behaviour.`).join('\n')
    const runDir = await makeRun({ confluenceDesign })
    const { prompt } = await buildSinglePhaseAgent('phase4a', F, runDir, { feature_id: F })
    expect(prompt).toContain(tokens[0])
    expect(prompt).toContain(tokens[19]) // 20th token — would be absent under cap=12
  })

  it('item 5: injects design-contract invariant tokens with an assert-verbatim instruction', async () => {
    const designContracts = [
      '| contract_id | testable_assertion |',
      '| --- | --- |',
      '| CT1 | the `library` registry holds the node and `layoutMode` equals 1 |',
    ].join('\n')
    const runDir = await makeRun({ designContracts })
    const { prompt } = await buildSinglePhaseAgent('phase4a', F, runDir, { feature_id: F })
    expect(prompt).toMatch(/assert each verbatim/i)
    expect(prompt).toContain('`library`')
    expect(prompt).toContain('`layoutMode`')
    expect(prompt).toContain('indent-4 subcategory heading')
    expect(prompt).toContain('- Execution round and <token>')
    expect(prompt).toContain('* <P?>')
    expect(prompt).toContain('indent-8')
    expect(prompt).toMatch(/Never put them on a `\* <P\?>` scenario-title line \(indent-8\)/)
  })

  it('item 5: no invariant block when no design_contracts file exists', async () => {
    const runDir = await makeRun({})
    const { prompt } = await buildSinglePhaseAgent('phase4a', F, runDir, { feature_id: F })
    expect(prompt).not.toMatch(/DESIGN-CONTRACT INVARIANTS — assert each verbatim/)
  })

  it('item 6: requires declared fixtures to be referenced by their exact name', async () => {
    const runDir = await makeRun({})
    const { prompt } = await buildSinglePhaseAgent('phase4a', F, runDir, { feature_id: F })
    expect(prompt).toMatch(/referenced by its exact declared name/i)
  })
})
