import { readFileSync } from 'node:fs'
import { dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'

const skillRoot = resolve(dirname(fileURLToPath(import.meta.url)), '../../..')
const skillMd = readFileSync(resolve(skillRoot, 'SKILL.md'), 'utf8')
const richComment = readFileSync(resolve(skillRoot, 'references/rich-comment.md'), 'utf8')

function frontmatterDescription(text) {
  const block = text.match(/^---\r?\n([\s\S]*?)\r?\n---/)
  expect(block, 'SKILL.md is missing YAML frontmatter').toBeTruthy()
  const match = block[1].match(/^description:\s*(.+)$/m)
  expect(match, 'SKILL.md frontmatter is missing description').toBeTruthy()
  return match[1]
}

describe('jira-cli skill contract for HTML evidence comments', () => {
  it('SKILL.md names the post-to-jira path and HTML helpers', () => {
    expect(skillMd).toMatch(/post to jira/i)
    expect(skillMd).toContain('references/rich-comment.md')
    expect(skillMd).toContain('contentFormat')
    expect(skillMd).toContain('build-comment-payload.sh')
  })

  it('description mentions HTML comments or screenshots', () => {
    const description = frontmatterDescription(skillMd)
    const mentionsHtmlComments = /html[^.\n]*comments/i.test(description)
    const mentionsScreenshots = /screenshots/i.test(description)
    expect(mentionsHtmlComments || mentionsScreenshots).toBe(true)
  })

  it('rich-comment.md covers upload, HTML post, width type, and format guide', () => {
    expect(richComment).toContain('uploadAttachmentToJiraIssue')
    expect(richComment).toContain('addOrEditJiraIssueComment')
    expect(richComment).toContain('data-width-type')
    expect(richComment).toContain('getContentFormatGuide')
    expect(richComment).toMatch(
      /do not also|do not call phase 2|phase 2 duplicates|embedding already attaches/i,
    )
  })

  it('does not claim the builder rejects every secret', () => {
    expect(skillMd).toMatch(/denylist/i)
    expect(skillMd).not.toMatch(/rejects those strings/)
    expect(richComment).toMatch(/denylist/i)
  })

  it('documents JSON part types and table cell shapes', () => {
    expect(richComment).toContain('text|strong|code|smartLink|mention|status|br')
    expect(richComment).toContain('string|{status}|{mention}|{code}|{href}')
  })
})
