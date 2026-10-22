import { expect, it } from 'vitest'
import { readFileSync, existsSync } from 'node:fs'
import { resolve } from 'node:path'

const skillRoot = resolve(import.meta.dirname, '../../..')
it('routes edited-plan operators to the structured lifecycle contract and preserves credential-source reporting instructions', () => {
  const skill = readFileSync(resolve(skillRoot, 'SKILL.md'), 'utf8')
  expect(skill).toContain('(references/edited-plan/execution.md)')
  expect(existsSync(resolve(skillRoot, 'reference/edited-plan-execution.md'))).toBe(false)
  expect(skill).not.toMatch(/reverification_data[^\n]+hold the live lab password/)
  const reference = readFileSync(resolve(skillRoot, 'references/edited-plan/execution.md'), 'utf8')
  expect(reference).toContain('../execution-findings/capture.md')
  expect(reference).toContain('execution-findings/index.md')
  expect(reference).toContain('source_shard')
})
