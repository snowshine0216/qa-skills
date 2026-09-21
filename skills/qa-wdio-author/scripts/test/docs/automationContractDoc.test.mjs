import { describe, expect, it } from 'vitest'
import { readFileSync } from 'node:fs'
import { dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import {
  CONTRACT_SCHEMA_VERSION_V1,
  CONTRACT_SCHEMA_VERSION_V2,
  CONTRACT_SCHEMA_VERSION_V3,
  COVERAGE_DISPOSITIONS,
} from '../../lib/contract/schema.mjs'

const skillRoot = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..', '..')
const CONTRACT_DOC = resolve(skillRoot, 'references', 'automation-contract.md')
const SKILL_MD = resolve(skillRoot, 'SKILL.md')
const HALT_DOC = resolve(skillRoot, 'references', 'halt.md')

describe('references/automation-contract.md', () => {
  const doc = readFileSync(CONTRACT_DOC, 'utf8')
  const skill = readFileSync(SKILL_MD, 'utf8')
  const halt = readFileSync(HALT_DOC, 'utf8')

  it('documents v1, v2, and v3 without treating v1 as the only live schema', () => {
    expect(doc).toContain(CONTRACT_SCHEMA_VERSION_V1)
    expect(doc).toContain(CONTRACT_SCHEMA_VERSION_V2)
    expect(doc).toContain(CONTRACT_SCHEMA_VERSION_V3)
    expect(doc).toMatch(/new runs mint|new run.*mint/i)
    expect(doc).toMatch(/never upgraded in place|never upgrade in place/i)
    expect(doc).toContain('procedure')
    expect(doc).toContain('requirements')
    expect(doc).toContain('coverage_map')
    expect(doc).toContain('clarification_sha256')
  })

  it('names coverage dispositions and the actionable procedure rule once', () => {
    for (const kind of COVERAGE_DISPOSITIONS) expect(doc, kind).toContain(kind)
    expect(doc).toMatch(/action/)
    expect(doc).toMatch(/expected/)
    expect(doc).toMatch(/at least one|non-empty/)
  })

  it('documents the generated binding destination boundary', () => {
    expect(doc).toContain('tests/wdio/specs/')
    expect(doc).toMatch(/exactly one.*\.js/i)
    expect(doc).toMatch(/create.*modify/i)
    expect(doc).toMatch(/page.object/i)
    expect(doc).toMatch(/delete/i)
  })

  it('leaves SKILL.md as the router and halt.md as the feedback authority', () => {
    expect(skill).toContain('references/automation-contract.md')
    expect(skill).not.toContain('"oracle_refs"')
    expect(skill).not.toMatch(/"steps":\s*\[\s*\{\s*"action"/)
    expect(halt).toContain('--plan-feedback')
    expect(halt).toMatch(/never approves/i)
    expect(doc).not.toMatch(/--plan-feedback FEEDBACK_FILE/)
  })
})
