import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'
import {
  REPRODUCED_HEADINGS,
  didNotReproDraftMeetsContract,
  markdownH2s,
  reproducedDraftMeetsContract,
} from '../../lib/draft/comment-structure.mjs'

const FIXTURES = fileURLToPath(new URL('./fixtures', import.meta.url))
const JIRA_COMMENT_MD = fileURLToPath(new URL('../../../references/jira-comment.md', import.meta.url))
const SKILL_MD = fileURLToPath(new URL('../../../SKILL.md', import.meta.url))
const INSPECT_MD = fileURLToPath(new URL('../../../references/inspect.md', import.meta.url))
const CLASSIFY_MD = fileURLToPath(new URL('../../../references/classify.md', import.meta.url))
const PUBLISH_MD = fileURLToPath(new URL('../../../references/publish.md', import.meta.url))
const REPRODUCE_MD = fileURLToPath(new URL('../../../references/reproduce.md', import.meta.url))

function read(path) {
  return readFileSync(path, 'utf8')
}

function fixture(name) {
  return read(`${FIXTURES}/${name}`)
}

describe('markdownH2s', () => {
  it('returns ## titles in document order', () => {
    const markdown = '# Title\n\n## How to reproduce in-house\n\nbody\n\n## Workaround\n'
    expect(markdownH2s(markdown)).toEqual([
      'How to reproduce in-house',
      'Workaround',
    ])
  })
})

describe('reproduced draft contract', () => {
  it('requires the three headings as the first three ## titles', () => {
    expect(REPRODUCED_HEADINGS).toEqual([
      'How to reproduce in-house',
      'Workaround',
      'Which PR introduced it, and why',
    ])
    const markdown = fixture('reproduced-regression.md')
    expect(reproducedDraftMeetsContract(markdown)).toBe(true)
    expect(reproducedDraftMeetsContract(markdown, { defectClass: 'upgrade-regression' })).toBe(true)
    expect(reproducedDraftMeetsContract(markdown, { defectClass: 'product regression' })).toBe(true)
  })

  it('still requires the PR heading when the hunt found nothing', () => {
    const markdown = fixture('reproduced-no-pr.md')
    expect(reproducedDraftMeetsContract(markdown)).toBe(true)
    expect(reproducedDraftMeetsContract(markdown, { defectClass: 'product regression' })).toBe(true)
    expect(markdown).toMatch(/no introducing PR found/i)
  })

  it('rejects a reproduced draft that leads with RCA instead of in-house steps', () => {
    const markdown = [
      '## Client cause',
      'AgXtab hides the handle.',
      '## How to reproduce in-house',
      'Open the report.',
      '## Workaround',
      'None.',
      '## Which PR introduced it, and why',
      'Unknown.',
    ].join('\n')
    expect(reproducedDraftMeetsContract(markdown)).toBe(false)
  })

  it('accepts env-only with the first two headings and rejects the default check', () => {
    const markdown = fixture('reproduced-env-only.md')
    expect(reproducedDraftMeetsContract(markdown, { defectClass: 'env-only' })).toBe(true)
    expect(reproducedDraftMeetsContract(markdown)).toBe(false)
    expect(reproducedDraftMeetsContract(markdown, { defectClass: 'upgrade-regression' })).toBe(false)
    expect(reproducedDraftMeetsContract(markdown, { defectClass: 'product regression' })).toBe(false)
  })

  it('rejects a regression draft that omits the PR heading', () => {
    const markdown = [
      '## How to reproduce in-house',
      'Open the report.',
      '## Workaround',
      'None.',
    ].join('\n')
    expect(reproducedDraftMeetsContract(markdown)).toBe(false)
    expect(reproducedDraftMeetsContract(markdown, { defectClass: 'product regression' })).toBe(false)
  })

  it('rejects env-only when the PR heading is still present', () => {
    const markdown = [
      '## How to reproduce in-house',
      'Open the report.',
      '## Workaround',
      'None.',
      '## Which PR introduced it, and why',
      'Should not appear for env-only.',
    ].join('\n')
    expect(reproducedDraftMeetsContract(markdown, { defectClass: 'env-only' })).toBe(false)
  })
})

describe('did-not-repro draft contract', () => {
  it('accepts a tried-in-house section and omits the PR heading', () => {
    const markdown = fixture('did-not-repro.md')
    expect(didNotReproDraftMeetsContract(markdown)).toBe(true)
    expect(markdownH2s(markdown)).not.toContain('Which PR introduced it, and why')
  })

  it('rejects a did-not-repro draft that still includes the PR heading', () => {
    const markdown = [
      '## What we tried in-house',
      'Opened the object; it worked.',
      '## Which PR introduced it, and why',
      'Should not appear.',
    ].join('\n')
    expect(didNotReproDraftMeetsContract(markdown)).toBe(false)
  })
})

describe('skill references name the contract', () => {
  it('jira-comment.md lists the three reproduced headings in order', () => {
    expect(markdownH2s(read(JIRA_COMMENT_MD)).slice(0, 3)).toEqual(REPRODUCED_HEADINGS)
  })

  it('SKILL.md stage 3 points at jira-comment.md and names did-not-repro', () => {
    const skill = read(SKILL_MD)
    const stage3 = skill.slice(skill.indexOf('### 3. Draft'), skill.indexOf('### 4. Post'))
    expect(stage3).toContain('jira-comment.md')
    expect(stage3).toContain('How to reproduce in-house')
    expect(stage3).toContain('What we tried in-house')
  })

  it('inspect.md hunts introducing PRs via strategyagile and gh search', () => {
    const inspect = read(INSPECT_MD)
    expect(inspect).toContain('strategyagile.md')
    expect(inspect).toContain('gh search prs')
    expect(inspect).toMatch(/introducing PR/i)
    expect(inspect).toContain('^ISSUE-KEY[;:]')
  })

  it('classify.md and jira-comment.md require heading 3 when the hunt finds nothing', () => {
    const classify = read(CLASSIFY_MD)
    const jiraComment = read(JIRA_COMMENT_MD)
    expect(classify).toMatch(/upgrade-regression/)
    expect(classify).toMatch(/product regression/)
    expect(classify).toMatch(/Which PR introduced it/)
    expect(classify).toMatch(/No introducing PR found/i)
    expect(jiraComment).toMatch(/No introducing PR found/i)
    expect(classify).not.toMatch(/when a historical PR explains the gate/)
    expect(jiraComment).not.toMatch(/when a historical PR explains the gate/)
  })

  it('publish.md and reproduce.md point at the comment skeleton', () => {
    expect(read(PUBLISH_MD)).toContain('jira-comment.md')
    expect(read(REPRODUCE_MD)).toMatch(/paste-ready|jira-comment/)
  })
})
