// Sole owner of SKILL.md YAML frontmatter validation
// (drift-remediation plan §1.1/§4.1).
//
// Repository policy requires a skill's frontmatter to carry `name`,
// `description`, `version` and `command`. This skill shipped without `version`,
// so nothing tied the operator-facing contract to a release of the package it
// describes — an operator reading SKILL.md had no way to tell which version of
// the skill the document was written against.
//
// activeDocsContract.test.mjs deliberately owns no frontmatter assertions: two
// suites checking the same block is how they drift apart.

import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { repoRoot } from '../../../../../test-support/testRoots.mjs'

const SKILL_ROOT = join(repoRoot(), 'skills', 'qa-plan-orchestrator')
const SKILL_MD = readFileSync(join(SKILL_ROOT, 'SKILL.md'), 'utf8')
const PACKAGE_JSON = JSON.parse(readFileSync(join(SKILL_ROOT, 'package.json'), 'utf8'))

// The frontmatter block is the content between the first two `---` fences.
function frontmatterBlock(markdown) {
  const m = markdown.match(/^---\n([\s\S]*?)\n---\n/)
  if (!m) throw new Error('SKILL.md has no YAML frontmatter block')
  return m[1]
}

// Top-level keys only: a line starting in column 0 with `key:`. Continuation
// lines of a folded scalar (`description: >`) are indented, so they are ignored.
function topLevelKeys(block) {
  return block.split('\n')
    .map((line) => line.match(/^([A-Za-z_][A-Za-z0-9_-]*):/))
    .filter(Boolean)
    .map((m) => m[1])
}

function scalarValue(block, key) {
  const m = block.match(new RegExp(`^${key}:[ \\t]*(.+)$`, 'm'))
  return m ? m[1].trim() : null
}

const BLOCK = frontmatterBlock(SKILL_MD)

describe('SKILL.md frontmatter contract', () => {
  it('declares name, description, version and command', () => {
    const keys = topLevelKeys(BLOCK)
    for (const required of ['name', 'description', 'version', 'command']) {
      expect(keys, `SKILL.md frontmatter is missing "${required}"`).toContain(required)
    }
  })

  it('name matches the skill directory', () => {
    expect(scalarValue(BLOCK, 'name')).toBe('qa-plan-orchestrator')
  })

  it('command points at the real entrypoint', () => {
    expect(scalarValue(BLOCK, 'command')).toBe('bash skills/qa-plan-orchestrator/scripts/run.sh')
  })

  it('version equals the skill package version', () => {
    expect(scalarValue(BLOCK, 'version')).toBe(PACKAGE_JSON.version)
  })
})
