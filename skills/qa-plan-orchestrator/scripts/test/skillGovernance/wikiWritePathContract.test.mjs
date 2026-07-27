// S10 findings #2, #4 and #7 — the wiki write path as documented.
//
// SKILL.md carried TWO "Write path" sections that contradicted each other.
// "Write path (advisory, post-run)" said collect + compile "stay
// operator-driven (not automatic)" and that a run prints an ingest advisory
// after promotion; "Write path (automatic, Phase 7)" said Phase 7 calls
// injectKnowledge itself. Both cannot be true, and the automatic one is the
// code (#4).
//
// The advisory claim was also stale in its own right (#2): no run prints that
// block unconditionally. The advisory only ever fires on the two failure
// branches in final/wikiInjectionHook.mjs, where it is the operator's manual
// fallback rather than the normal end of a run.
//
// And one sentence stated the opposite of the owning skill's contract (#7):
// drafts were described as needing review before retrieval surfaces them,
// while strategy-knowledge/SKILL.md — which owns the lifecycle — says drafts
// are immediately retrieval-eligible. wikiRetrieval.mjs excludes only
// `deprecated`; 47 of 589 articles are draft, so believing the wrong sentence
// means believing 8% of the catalog is invisible when it is not.
//
// These pin load-bearing FACTS, not wording, in the style of
// activeDocsContract.test.mjs.
import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { repoRoot } from '../../../../../test-support/testRoots.mjs'

const REPO_ROOT = repoRoot()
const read = (...parts) => readFileSync(join(REPO_ROOT, ...parts), 'utf8')

const SKILL_MD = read('skills', 'qa-plan-orchestrator', 'SKILL.md')
const KNOWLEDGE_SKILL_MD = read('skills', 'strategy-knowledge', 'SKILL.md')

/** Section body from a heading to the next heading of the same or higher level. */
function section(markdown, headingRe) {
  const lines = markdown.split('\n')
  const start = lines.findIndex((line) => headingRe.test(line))
  if (start === -1) return ''
  const level = (lines[start].match(/^#+/) ?? ['###'])[0].length
  const rest = lines.slice(start + 1)
  const end = rest.findIndex((line) => /^#+ /.test(line) && (line.match(/^#+/)[0].length <= level))
  return (end === -1 ? rest : rest.slice(0, end)).join('\n')
}

describe('wiki write path — one section, not two (finding #4)', () => {
  it('documents exactly one Write path section', () => {
    const headings = SKILL_MD.split('\n').filter((line) => /^### Write path/.test(line))
    expect(headings).toHaveLength(1)
  })

  it('no longer claims collect + compile stay operator-driven', () => {
    expect(SKILL_MD).not.toMatch(/stay operator-driven \(not automatic\)/)
  })

  it('describes the write path as automatic', () => {
    const heading = SKILL_MD.split('\n').find((line) => /^### Write path/.test(line))
    expect(heading).toMatch(/automatic/i)
  })
})

describe('wiki write path — the advisory is a fallback, not an unconditional epilogue (finding #2)', () => {
  const writePath = () => section(SKILL_MD, /^### Write path/)

  it('does not claim a run prints the ingest advisory after promotion', () => {
    expect(writePath()).not.toMatch(/prints a wiki ingest\s+advisory/)
    expect(SKILL_MD).not.toMatch(/\[wiki\] Ingest advisory: run/)
  })

  it('states the condition under which the advisory does appear', () => {
    expect(writePath()).toMatch(/fallback|fails|failure|unavailable/i)
  })
})

describe('wiki write path — --refine runs the same hook (finding #3, doc side)', () => {
  it('documents that --refine runs the post-finalization hook too', () => {
    expect(section(SKILL_MD, /^### Write path/)).toMatch(/--refine/)
  })
})

describe('draft retrieval eligibility agrees with the owning skill (finding #7)', () => {
  it('strategy-knowledge still owns the contract this asserts against', () => {
    expect(KNOWLEDGE_SKILL_MD).toMatch(/immediately retrieval-eligible/)
  })

  it('does not claim drafts must be reviewed before retrieval surfaces them', () => {
    expect(SKILL_MD).not.toMatch(/must be reviewed before retrieval/)
  })

  it('states that compiled drafts are retrieval-eligible', () => {
    expect(SKILL_MD).toMatch(/retrieval-eligible/)
  })

  it('names the only excluded status, matching wikiRetrieval', () => {
    expect(SKILL_MD).toMatch(/`?deprecated`? is excluded|only `deprecated`/)
  })
})
