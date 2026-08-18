import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'
import { buildWikiComment, uniqueAttachmentNames } from '../../lib/publish/wiki-comment.mjs'

const SOURCE_PATH = fileURLToPath(
  new URL('../../lib/publish/wiki-comment.mjs', import.meta.url),
)

describe('buildWikiComment', () => {
  it('is a named export and returns a string', () => {
    const wiki = buildWikiComment({
      title: 'BCFR-5960',
      findingsMarkdown: 'Looks like a miss.',
      attachmentFilenames: [],
    })
    expect(typeof wiki).toBe('string')
    expect(wiki.length).toBeGreaterThan(0)
  })

  it('includes the title as an h2 wiki heading', () => {
    const wiki = buildWikiComment({
      title: 'BCFR-5960',
      findingsMarkdown: 'Looks like a miss.',
      attachmentFilenames: [],
    })
    expect(wiki).toContain('h2. BCFR-5960')
  })

  it('converts findings markdown headings to h3 wiki markup', () => {
    const wiki = buildWikiComment({
      title: 'BCFR-5960',
      findingsMarkdown: '## Root cause\nReports fail after upgrade.',
      attachmentFilenames: [],
    })
    expect(wiki).toContain('h3. Root cause')
    expect(wiki).toContain('Reports fail after upgrade.')
  })

  it('converts markdown emphasis and code to wiki markup', () => {
    const wiki = buildWikiComment({
      title: 'BCFR-5960',
      findingsMarkdown: 'Use `UseInheritedLongName` in the **Prompts** folder.',
      attachmentFilenames: [],
    })
    expect(wiki).toContain('{{UseInheritedLongName}}')
    expect(wiki).toContain('*Prompts*')
  })

  it('includes a thumbnail line for each attachment filename', () => {
    const wiki = buildWikiComment({
      title: 'BCFR-5960',
      findingsMarkdown: 'See screenshots.',
      attachmentFilenames: ['shot1.png', 'shot2.png'],
    })
    expect(wiki).toContain('!shot1.png|thumbnail!')
    expect(wiki).toContain('!shot2.png|thumbnail!')
  })

  it('omits thumbnail lines when the attachment list is empty', () => {
    const wiki = buildWikiComment({
      title: 'BCFR-5960',
      findingsMarkdown: 'No screenshots.',
      attachmentFilenames: [],
    })
    expect(wiki).not.toMatch(/!\S+\|thumbnail!/)
    expect(wiki).not.toContain('!')
  })

  it('does not invent secrets when findings mention none', () => {
    const wiki = buildWikiComment({
      title: 'BCFR-5960',
      findingsMarkdown: 'Reproduced on the ticket env. No credentials in the ticket.',
      attachmentFilenames: [],
    })
    expect(wiki).not.toMatch(/JIRA_API_TOKEN/)
    expect(wiki).not.toMatch(/Bearer\s+\S+/)
    expect(wiki).not.toMatch(/api[_-]?token/i)
  })

  it('is a pure function with no I/O', () => {
    const source = readFileSync(SOURCE_PATH, 'utf8')
    const first = buildWikiComment({
      title: 'BCFR-5960',
      findingsMarkdown: '## Finding\nStable.',
      attachmentFilenames: ['a.png'],
    })
    const second = buildWikiComment({
      title: 'BCFR-5960',
      findingsMarkdown: '## Finding\nStable.',
      attachmentFilenames: ['a.png'],
    })
    expect(first).toBe(second)
    expect(source).not.toMatch(/\b(writeFileSync|appendFileSync|mkdirSync|fetch)\b/)
  })
})

describe('uniqueAttachmentNames', () => {
  it('keeps basename when every file name is distinct', () => {
    expect(uniqueAttachmentNames({ files: ['shot1.png', 'customer-env/shot2.png'] })).toEqual([
      'shot1.png',
      'shot2.png',
    ])
  })

  it('prefixes colliding basenames with the parent directory', () => {
    expect(uniqueAttachmentNames({
      files: ['customer-env/shot.png', 'inhouse/shot.png'],
    })).toEqual([
      'customer-env-shot.png',
      'inhouse-shot.png',
    ])
  })

  it('prefixes colliding absolute paths with the parent directory', () => {
    expect(uniqueAttachmentNames({
      files: ['/tmp/customer-env/shot.png', '/var/inhouse/shot.png'],
    })).toEqual([
      'customer-env-shot.png',
      'inhouse-shot.png',
    ])
  })

  it('replaces unsafe parent characters with a dash', () => {
    expect(uniqueAttachmentNames({
      files: ['foo|bar/shot.png', 'inhouse/shot.png'],
    })).toEqual([
      'foo-bar-shot.png',
      'inhouse-shot.png',
    ])
  })

  it('appends -2 when parent-prefixed names still collide', () => {
    expect(uniqueAttachmentNames({
      files: ['foo/bar/shot.png', 'baz/bar/shot.png'],
    })).toEqual([
      'bar-shot.png',
      'bar-shot.png-2',
    ])
  })
})
