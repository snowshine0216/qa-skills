import { afterEach, describe, expect, it } from 'vitest'
import { existsSync, mkdtempSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import {
  prepareAutomationRequirements,
  writeAutomationRequirementsSidecar,
} from '../../lib/automationRequirements/emission.mjs'
import {
  AUTOMATION_REQUIREMENTS_FILENAME,
  AUTOMATION_REQUIREMENTS_VERSION,
  planSha256,
} from '../../lib/automationRequirements/schema.mjs'
import { validateAutomationRequirements } from '../../lib/automationRequirements/validate.mjs'

const FEATURE_ID = 'FEAT-1'
const PURPOSE_ONLY = [
  `${FEATURE_ID} Purpose only`,
  '- Catalog',
  '    - Open',
  '        * <P1> Purpose-looking open',
  '            - Applies to: Library-Report/authoring',
  '                - Open the item',
  '',
].join('\n')
const PAIRED = [
  `${FEATURE_ID} Catalog stamp`,
  '- Catalog',
  '    - Open',
  '        * <P1> First-open consumption shows a stamp',
  '            - Applies to: Library-Report/consumption',
  '                - Open the catalog item the first time',
  '                    - The stamp is a valid timestamp',
  '',
].join('\n')

describe('prepareAutomationRequirements', () => {
  it('throws before any caller can write when a Library scenario has no paired steps', () => {
    expect(() => prepareAutomationRequirements({ featureId: FEATURE_ID, planText: PURPOSE_ONLY }))
      .toThrow(/phase-7 refuses promotion: automation requirements invalid/)
    expect(() => prepareAutomationRequirements({ featureId: FEATURE_ID, planText: PURPOSE_ONLY }))
      .toThrow(/paired/)
  })

  it('returns a hash-bound empty sidecar when the plan has no executable scenarios', () => {
    const planText = `${FEATURE_ID} empty plan\n`
    const sidecar = prepareAutomationRequirements({ featureId: FEATURE_ID, planText })
    expect(sidecar).toEqual({
      version: AUTOMATION_REQUIREMENTS_VERSION,
      feature_id: FEATURE_ID,
      plan_sha256: planSha256(planText),
      clarification_sha256: sidecar.clarification_sha256,
      requirements: [],
    })
    expect(sidecar.clarification_sha256).toMatch(/^[0-9a-f]{64}$/)
    expect(validateAutomationRequirements(sidecar, { planText, featureId: FEATURE_ID }))
      .toEqual({ ok: true, failures: [] })
  })

  it('returns a sidecar whose plan_sha256 is the digest of the exact plan bytes', () => {
    const sidecar = prepareAutomationRequirements({ featureId: FEATURE_ID, planText: PAIRED })
    expect(sidecar.plan_sha256).toBe(planSha256(PAIRED))
    expect(sidecar.requirements).toHaveLength(1)
    expect(sidecar.requirements[0].source.title).toBe('First-open consumption shows a stamp')
    expect(validateAutomationRequirements(sidecar, { planText: PAIRED, featureId: FEATURE_ID }))
      .toEqual({ ok: true, failures: [] })
  })
})

describe('writeAutomationRequirementsSidecar', () => {
  const dirs = []
  afterEach(() => { while (dirs.length) rmSync(dirs.pop(), { recursive: true, force: true }) })

  it('writes qa_automation_requirements.json atomically next to the plan', async () => {
    const runDir = mkdtempSync(join(tmpdir(), 'automation-req-emit-'))
    dirs.push(runDir)
    const sidecar = prepareAutomationRequirements({ featureId: FEATURE_ID, planText: PAIRED })

    const writtenPath = await writeAutomationRequirementsSidecar(runDir, sidecar)

    expect(writtenPath).toBe(join(runDir, AUTOMATION_REQUIREMENTS_FILENAME))
    expect(existsSync(writtenPath)).toBe(true)
    expect(JSON.parse(readFileSync(writtenPath, 'utf8'))).toEqual(sidecar)
  })
})
