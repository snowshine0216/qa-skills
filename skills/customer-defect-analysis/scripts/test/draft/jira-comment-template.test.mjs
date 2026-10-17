import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { COMPACT_REPRODUCED_HEADINGS, COMPACT_ARTIFACT_HEADINGS } from '../../lib/draft/format-adapter.mjs'
import { markdownH3s } from '../../lib/draft/comment-structure.mjs'
const template = new URL('../../../templates/jira-comment-draft.md', import.meta.url)
describe('compact scaffold', () => {
  it('offers generic reproduced and artifact-only variants without credentials or internal axes', () => {
    const markdown = readFileSync(template, 'utf8')
    const [reproduced, artifact] = markdown.split('# Artifact-only variant')
    expect(markdownH3s(reproduced)).toEqual(COMPACT_REPRODUCED_HEADINGS)
    expect(markdownH3s(artifact)).toEqual(COMPACT_ARTIFACT_HEADINGS)
    expect(markdown).not.toMatch(/Password:|scopeDomain|objectKind|BCDA-11956|BE Synthèse/)
    expect(markdown).toMatch(/not a proven regression/)
  })
})
