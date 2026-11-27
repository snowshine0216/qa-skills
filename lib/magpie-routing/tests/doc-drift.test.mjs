// The reference doc's generated tables must match the code they describe.
// Each table sits between `<!-- generated:<name> -->` and `<!-- /generated:<name> -->`
// markers in docs/reference/magpie-routing.md. Regenerate with:
//   node lib/magpie-routing/cli/doc-tables.mjs --write
import { readFileSync } from 'node:fs'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'

import { DOC_TABLES, readGeneratedBlock, replaceGeneratedBlock } from '../doc-tables.mjs'

const REPO_ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..', '..')
const DOC_PATH = join(REPO_ROOT, 'docs', 'reference', 'magpie-routing.md')
const doc = () => readFileSync(DOC_PATH, 'utf8')

describe('magpie-routing reference doc', () => {
  it.each(Object.keys(DOC_TABLES))('the %s table matches the code', (name) => {
    expect(readGeneratedBlock(doc(), name), 'run: node lib/magpie-routing/cli/doc-tables.mjs --write').toBe(
      DOC_TABLES[name](),
    )
  })
})

describe('generated block helpers', () => {
  const sample = 'intro\n<!-- generated:x -->\nold\n<!-- /generated:x -->\noutro\n'

  it('reads the text between the markers', () => {
    expect(readGeneratedBlock(sample, 'x')).toBe('old\n')
  })

  it('replaces only the text between the markers', () => {
    expect(replaceGeneratedBlock(sample, 'x', 'new\n')).toBe(
      'intro\n<!-- generated:x -->\nnew\n<!-- /generated:x -->\noutro\n',
    )
  })

  it('fails when a block is missing', () => {
    expect(() => readGeneratedBlock('nothing here', 'x')).toThrow('Missing generated block "x"')
  })
})

describe('drift detection', () => {
  it('catches a group member changed in the doc only', () => {
    const tampered = doc().replace('claude/claude-opus-5-5:high', 'claude/claude-opus-5-5:medium')
    expect(tampered).not.toBe(doc())
    expect(readGeneratedBlock(tampered, 'groups')).not.toBe(DOC_TABLES.groups())
  })
})
