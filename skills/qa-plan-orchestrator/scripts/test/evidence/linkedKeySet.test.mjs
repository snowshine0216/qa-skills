import { readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'
import { extractLinkedKeys, renderKeySearchList } from '../../lib/evidence/linkedKeySet.mjs'

const HERE = dirname(fileURLToPath(import.meta.url))

// The fixture check 3.3 names: 4 child stories and 2 linked defects, so the
// full key set is the feature plus six.
const RELATED = `# Related Issues: BCIN-8194

Fetched via \`skills/jira-cli\` on 2026-07-17.

## Linked Key Inventory

| relation | key | type | status |
| --- | --- | --- | --- |
| parent | PRD-208 | Feature | In Progress |
| child | BCIN-7815 | Story | To Do |
| child | BCDS-3814 | Story | In Progress |
| child | BCDA-10608 | Story | To Do |
| child | BCIN-9107 | Story | In Progress |
| linked_customer_defect | BCIN-9138 | Defect | Open |
| linked_internal_defect | DE-44120 | Defect | Open |

## Child Issue: BCIN-7815

Its own TC-4 and AC1 rows are prose, not keys. Build 11.6.0800.00197 is not a key either.
`

describe('extractLinkedKeys — the full key set, from the artifact', () => {
  it('names the feature plus every key in the inventory', () => {
    expect(extractLinkedKeys(RELATED, 'BCIN-8194')).toEqual([
      'BCIN-8194', 'PRD-208', 'BCIN-7815', 'BCDS-3814', 'BCDA-10608', 'BCIN-9107', 'BCIN-9138', 'DE-44120',
    ])
  })

  it('covers the shape check 3.3 asks for — 4 child stories and 2 linked defects means 7 keys', () => {
    const keys = extractLinkedKeys(RELATED, 'BCIN-8194').filter((key) => key !== 'PRD-208')
    expect(keys).toHaveLength(7)
  })

  it('reads child STORIES, not only child defects — the 2026-07-28 miss', () => {
    const keys = extractLinkedKeys(RELATED, 'BCIN-8194')
    for (const story of ['BCIN-7815', 'BCDS-3814', 'BCDA-10608', 'BCIN-9107']) {
      expect(keys).toContain(story)
    }
  })

  it('does not mistake TC-4, AC1 or a build number for a Jira key', () => {
    const keys = extractLinkedKeys(RELATED, 'BCIN-8194')
    expect(keys.some((key) => key.startsWith('TC-'))).toBe(false)
    expect(keys).not.toContain('AC1')
    expect(keys.join(' ')).not.toContain('11.6')
  })

  it('skips absent cells rather than emitting them as keys', () => {
    const markdown = `| relation | key |
| --- | --- |
| linked customer defect | _none_ |
| linked internal defect | — |
| child | BCIN-1 |
`
    expect(extractLinkedKeys(markdown, 'BCIN-8194')).toEqual(['BCIN-8194', 'BCIN-1'])
  })

  it('deduplicates and keeps document order', () => {
    const markdown = `| key | note |
| --- | --- |
| BCIN-2 | first |
| BCIN-1 | second |
| BCIN-2 | repeat |
`
    expect(extractLinkedKeys(markdown, 'BCIN-1')).toEqual(['BCIN-1', 'BCIN-2'])
  })

  it('ignores tables that have no key column', () => {
    const markdown = `| field | value |
| --- | --- |
| parent | PRD-208 |
`
    expect(extractLinkedKeys(markdown, 'BCIN-8194')).toEqual(['BCIN-8194'])
  })

  it('returns just the feature key when the artifact is missing or empty', () => {
    expect(extractLinkedKeys('', 'BCIN-8194')).toEqual(['BCIN-8194'])
    expect(extractLinkedKeys(null, 'BCIN-8194')).toEqual(['BCIN-8194'])
    expect(extractLinkedKeys(undefined, 'BCIN-8194')).toEqual(['BCIN-8194'])
  })

  it('returns an empty set rather than throwing when there is no feature key either', () => {
    expect(extractLinkedKeys('', '')).toEqual([])
  })

  it('is pure', () => {
    expect(extractLinkedKeys(RELATED, 'BCIN-8194')).toEqual(extractLinkedKeys(RELATED, 'BCIN-8194'))
  })
})

describe('extractLinkedKeys — against the real 2026-07-28 artifact', () => {
  const real = (() => {
    try {
      return readFileSync(join(HERE, 'fixtures', 'jira_related_issues_BCIN-8194.md'), 'utf8')
    } catch {
      return null
    }
  })()

  it('recovers the four child stories and the subtask the pilot run recorded', () => {
    expect(real).not.toBeNull()
    const keys = extractLinkedKeys(real, 'BCIN-8194')
    for (const key of ['BCIN-7815', 'BCDS-3814', 'BCDA-10608', 'BCIN-9107', 'BCIN-9109']) {
      expect(keys).toContain(key)
    }
  })

  it('leads with the feature key', () => {
    expect(extractLinkedKeys(real, 'BCIN-8194')[0]).toBe('BCIN-8194')
  })
})

describe('renderKeySearchList', () => {
  it('quotes each key so the search clause reads as exact-match', () => {
    expect(renderKeySearchList(['BCIN-8194', 'BCIN-7815'])).toBe('"BCIN-8194", "BCIN-7815"')
  })

  it('says so plainly when nothing resolved', () => {
    expect(renderKeySearchList([])).toBe('(none resolved)')
  })
})
