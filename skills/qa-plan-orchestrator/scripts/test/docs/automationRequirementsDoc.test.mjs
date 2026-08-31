import { describe, expect, it } from 'vitest'
import { existsSync, readFileSync } from 'node:fs'
import { dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import {
  AUTOMATION_REQUIREMENTS_FILENAME,
  DISPOSITION_KINDS,
} from '../../lib/automationRequirements/schema.mjs'

const skillRoot = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..', '..')
const SKILL_MD = resolve(skillRoot, 'SKILL.md')
const REFERENCE = resolve(skillRoot, 'references', 'automation-requirements.md')

describe('QPO automation-requirements operator docs', () => {
  const skill = readFileSync(SKILL_MD, 'utf8')
  const reference = () => readFileSync(REFERENCE, 'utf8')

  it('keeps the sidecar contract in a dedicated reference, not a SKILL.md schema dump', () => {
    expect(existsSync(REFERENCE)).toBe(true)
    expect(skill).toContain('references/automation-requirements.md')
    expect(skill).not.toContain('"source_requirement_ids"')
    expect(skill).not.toMatch(/"disposition":\s*\{\s*"kind":/)
  })

  it('names the sidecar filename, hash binding, and fail-closed emission', () => {
    const doc = reference()
    expect(doc).toContain(AUTOMATION_REQUIREMENTS_FILENAME)
    expect(doc).toContain('plan_sha256')
    expect(doc).toMatch(/fail-closed|refuses promotion|fails closed/i)
    expect(doc).toMatch(/simplified/)
    expect(doc).toMatch(/comprehensive/)
  })

  it('documents every disposition and the Library browser e2e_candidate default', () => {
    const doc = reference()
    for (const kind of DISPOSITION_KINDS) expect(doc, kind).toContain(kind)
    expect(doc).toMatch(/Library browser.*e2e_candidate|e2e_candidate.*Library/i)
    expect(doc).toMatch(/GitHub|CIF|Change-impact/)
    expect(doc).toMatch(/cannot drop|cannot erase|cannot remove/i)
  })

  it('SKILL.md points at Phase 7 sidecar emission for both generators without pasting the schema', () => {
    expect(skill).toContain(AUTOMATION_REQUIREMENTS_FILENAME)
    expect(skill).toMatch(/Phase 7/)
    expect(skill).toMatch(/simplified/)
    expect(skill).toMatch(/comprehensive/)
    expect(skill).toMatch(/legacy human projection|legacy-only|legacy human/i)
  })
})
