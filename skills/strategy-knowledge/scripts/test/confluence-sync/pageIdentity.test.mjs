import { describe, expect, it } from 'vitest'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { loadSourceRegistry, resolveSource } from '../../lib/config/sourceRegistry.mjs'
import { featureKeyFromTitle } from '../../lib/confluence-sync/pageIdentity.mjs'

const testDir = dirname(fileURLToPath(import.meta.url))
const configPath = join(testDir, '..', 'fixtures', 'confluence-tree', 'source-config.json')

describe('configured feature identity', () => {
  it('recognizes Jira-style keys and legacy F-number feature keys', () => {
    const source = resolveSource(loadSourceRegistry(configPath))
    expect(featureKeyFromTitle('BCIN-7289 QA plan', source.feature_page_pattern)).toBe('BCIN-7289')
    expect(featureKeyFromTitle('F43011 Feature QA', source.feature_page_pattern)).toBe('F43011')
  })
})
