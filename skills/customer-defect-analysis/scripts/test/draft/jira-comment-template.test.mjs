import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'
import {
  ARTIFACT_ONLY_SCAFFOLD_HEADINGS,
  REPRODUCED_SCAFFOLD_HEADINGS,
  markdownH3s,
} from '../../lib/draft/comment-structure.mjs'

const TEMPLATE = fileURLToPath(new URL('../../../templates/jira-comment-draft.md', import.meta.url))

describe('jira comment template', () => {
  it('offers both reproduced and artifact-only structures without ticket-specific content', () => {
    const markdown = readFileSync(TEMPLATE, 'utf8')
    const headings = markdownH3s(markdown)

    expect(headings.slice(0, REPRODUCED_SCAFFOLD_HEADINGS.length)).toEqual(REPRODUCED_SCAFFOLD_HEADINGS)
    expect(markdown).toContain('# Artifact-only variant')
    expect(headings.slice(headings.indexOf('Environment and fixture', 1)))
      .toEqual(expect.arrayContaining(ARTIFACT_ONLY_SCAFFOLD_HEADINGS))
    expect(markdown).not.toContain('renderCausalEvidenceSection')
    expect(markdown).toContain('### In-house reproduction decision')
    expect(markdown).not.toMatch(/BCVE-10329|Graph Matrix|MojoJS|tec-l-1183620/i)
  })
})
