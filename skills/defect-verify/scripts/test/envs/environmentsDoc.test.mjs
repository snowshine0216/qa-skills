import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { ENV_REGISTRY } from '../../lib/envs/registry.mjs'

const DOC = readFileSync(resolve(import.meta.dirname, '..', '..', '..', 'references', 'environments.md'), 'utf8')

describe('references/environments.md', () => {
  it('names every registry env in the table of its support level', () => {
    const [supported, unsupported] = DOC.split(/^## Unsupported/m)
    for (const e of ENV_REGISTRY) {
      expect(e.support === 'supported' ? supported : unsupported ?? '').toContain(`\`${e.label}\``)
    }
  })
})
