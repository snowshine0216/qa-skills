import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'

const SKILL_MD = fileURLToPath(new URL('../../../SKILL.md', import.meta.url))
const REPRODUCE_MD = fileURLToPath(new URL('../../../references/reproduce.md', import.meta.url))
const JIRA_COMMENT_MD = fileURLToPath(new URL('../../../references/jira-comment.md', import.meta.url))
const FILES = [SKILL_MD, REPRODUCE_MD, JIRA_COMMENT_MD]

function read(path) {
  return readFileSync(path, 'utf8')
}

describe('confirm prompt quotes lock.primary', () => {
  it('requires the confirm prompt to quote lock.primary surface, objectKind, and symptom', () => {
    for (const path of FILES) {
      const text = read(path)
      expect(text, path).toMatch(/lock\.primary/)
      expect(text, path).toMatch(/confirm prompt/i)
      expect(text, path).toMatch(/surface/)
      expect(text, path).toMatch(/objectKind/)
      expect(text, path).toMatch(/symptom/)
      expect(text, path).toMatch(/verbatim/)
    }
  })

  it('applies reproduced/yes only to the primary statement', () => {
    for (const path of FILES) {
      const text = read(path)
      expect(text, path).toMatch(/`reproduced` \/ `yes` applies only to that (primary )?statement/)
    }
  })

  it('must not confirm a secondary observation as the ticket', () => {
    for (const path of FILES) {
      const text = read(path)
      expect(text, path).toMatch(/do not ask whether a secondary observation[\s\S]{0,80}matches the ticket/i)
    }
  })

  it('places confirm at the reproduce.md reproduced/yes gate, not publish approve', () => {
    expect(read(REPRODUCE_MD)).toMatch(/confirm prompt/)
    expect(read(REPRODUCE_MD)).toMatch(/not the publish `approve` gate|not at publish approve/i)
    expect(read(SKILL_MD)).toMatch(/confirm prompt/)
    expect(read(JIRA_COMMENT_MD)).toMatch(/reproduce\.md confirm gate|not at publish approve/i)
  })
})
