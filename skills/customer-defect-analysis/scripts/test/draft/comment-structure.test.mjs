import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'
import {
  BASE_REPRODUCED_HEADINGS,
  INTRODUCING_PR_HEADING,
  REPRODUCED_SCAFFOLD_HEADINGS,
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
const EVALS_JSON = fileURLToPath(new URL('../../../evals/evals.json', import.meta.url))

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
  it('accepts the richer reproduced scaffold while keeping generated evidence as its own section', () => {
    const markdown = [
      '## Investigation result',
      'Reproduced in-house.',
      '## Environment and fixture or artifact set',
      'Environment and fixture details.',
      '## Detailed reproduction steps',
      '1. Replay the reported action.',
      '## Actual result',
      'Observed result.',
      '## Expected result',
      'Supported expected result.',
      '## Code-path and artifact findings',
      'Evidence summary.',
      '## Correlated network and console evidence',
      'Capture summary.',
      '## Deployment lineage',
      'Not yet established.',
      '## Classification and causal evidence',
      'Generated content.',
      '## Recommended ownership',
      'Evidence-backed team recommendation.',
      '## Recommended next engineering checks',
      '1. Run the next discriminating check.',
    ].join('\n')

    expect(reproducedDraftMeetsContract(markdown)).toBe(true)
  })

  it('accepts an artifact-only scaffold with an explicit in-house skip reason', () => {
    const markdown = [
      '## Investigation result',
      'Artifact analysis complete; in-house reproduction skipped.',
      '## Environment and fixture or artifact set',
      'Reviewed attachment evidence.',
      '## In-house reproduction decision',
      'Skipped because the issue is mobile.',
      '## Actual result',
      'Observed customer artifact result.',
      '## Expected result',
      'Expected result from ticket evidence.',
      '## Code-path and artifact findings',
      'Artifact findings.',
      '## Classification and causal evidence',
      'Generated content.',
      '## Recommended ownership',
      'Team routing is unknown.',
      '## Recommended next engineering checks',
      '1. Obtain platform logs.',
    ].join('\n')

    expect(didNotReproDraftMeetsContract(markdown)).toBe(true)
  })
  it('always requires classification separately from reproduction and workaround', () => {
    expect(BASE_REPRODUCED_HEADINGS).toEqual([
      'How to reproduce in-house',
      'Workaround',
      'Classification and causal evidence',
    ])
    expect(reproducedDraftMeetsContract(fixture('reproduced-env-only.md'), {
      changeStatus: 'no-regression-evidence',
    })).toBe(true)
  })

  it('rejects the introducing PR heading when regression is not proven', () => {
    const markdown = fixture('reproduced-no-pr.md')
    expect(reproducedDraftMeetsContract(markdown, {
      changeStatus: 'suspected-regression',
      hasValidatedIntroducingPr: false,
    })).toBe(true)
    expect(markdownH2s(markdown)).not.toContain(INTRODUCING_PR_HEADING)
  })

  it('rejects a reproduced draft that leads with RCA instead of in-house steps', () => {
    const markdown = [
      '## Client cause',
      'AgXtab hides the handle.',
      '## How to reproduce in-house',
      'Open the report.',
      '## Workaround',
      'None.',
      '## Classification and causal evidence',
      'Unproven.',
    ].join('\n')
    expect(reproducedDraftMeetsContract(markdown)).toBe(false)
  })

  it('keeps introducing-change detail in classification and rejects a separate PR heading', () => {
    const markdown = fixture('reproduced-regression.md')
    expect(reproducedDraftMeetsContract(markdown)).toBe(true)
    expect(reproducedDraftMeetsContract([
      markdown,
      '## Which PR introduced it, and why',
      'Should not appear outside the generated section.',
    ].join('\n'))).toBe(false)
  })

  it('rejects the PR heading for no-regression-evidence', () => {
    const markdown = [
      '## How to reproduce in-house',
      'Open the report.',
      '## Workaround',
      'None.',
      '## Classification and causal evidence',
      'Environment config; no regression evidence.',
      '## Which PR introduced it, and why',
      'Should not appear.',
    ].join('\n')
    expect(reproducedDraftMeetsContract(markdown, {
      changeStatus: 'no-regression-evidence',
    })).toBe(false)
  })
})

describe('did-not-repro draft contract', () => {
  it('accepts a tried-in-house section plus classification and omits the PR heading', () => {
    const markdown = fixture('did-not-repro.md')
    expect(didNotReproDraftMeetsContract(markdown)).toBe(true)
    expect(markdownH2s(markdown)).toContain('Classification and causal evidence')
    expect(markdownH2s(markdown)).not.toContain(INTRODUCING_PR_HEADING)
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
  it('jira-comment.md lists the rich reproduced headings in order', () => {
    expect(markdownH2s(read(JIRA_COMMENT_MD)).slice(0, REPRODUCED_SCAFFOLD_HEADINGS.length))
      .toEqual(REPRODUCED_SCAFFOLD_HEADINGS)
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

  it('classify.md and jira-comment.md separate axes and require the generated section', () => {
    const classify = read(CLASSIFY_MD)
    const jiraComment = read(JIRA_COMMENT_MD)
    expect(classify).toMatch(/scopeDomain/)
    expect(classify).toMatch(/changeStatus/)
    expect(classify).toMatch(/proven-regression/)
    expect(classify).toMatch(/contradictory[\s\S]{0,120}unresolved/i)
    expect(classify).toMatch(/causalStatus: established/)
    expect(classify).toContain('renderCausalEvidenceSection')
    expect(jiraComment).toMatch(/Classification and causal evidence/)
    expect(jiraComment).toContain('renderCausalEvidenceSection')
    expect(jiraComment).toMatch(/no separate introducing-PR heading/i)
    expect(jiraComment).toContain('Recommended ownership')
    expect(classify).toMatch(/recommended team/i)
    expect(classify).toMatch(/current Jira assignee/i)
    expect(classify).toMatch(/CODEOWNERS/)
  })

  it('publish.md and reproduce.md point at the comment skeleton', () => {
    expect(read(PUBLISH_MD)).toContain('jira-comment.md')
    expect(read(REPRODUCE_MD)).toMatch(/paste-ready|jira-comment/)
  })

  it('documents the human semantic-proof review at the publish boundary', () => {
    const publish = read(PUBLISH_MD)
    const skill = read(SKILL_MD)
    expect(publish).toMatch(/existence and readability[\s\S]{0,120}not semantic proof/i)
    expect(publish).toMatch(/inspect the generated evidence mapping and source artifacts/i)
    expect(skill).toMatch(/inspect the generated evidence mapping and source artifacts/i)
  })

  it('documents scope proof fields, bounded reads, and the immutable publish snapshot', () => {
    const classify = read(CLASSIFY_MD)
    const inspect = read(INSPECT_MD)
    const publish = read(PUBLISH_MD)
    expect(classify).toMatch(/customerOnly[\s\S]{0,120}environmentEvidence[\s\S]{0,120}locator/i)
    expect(inspect).toContain('migrationEvidence')
    expect(inspect).toContain('unsupportedCapabilityEvidence')
    expect(publish).toMatch(/5 MiB/)
    expect(publish).toMatch(/validated snapshot/i)
  })

  it('evals cover false-regression and true-regression customer cases', () => {
    const evals = JSON.parse(read(EVALS_JSON)).evals
    const prompts = evals.map((item) => item.prompt).join('\n').toLowerCase()
    expect(prompts).toContain('no equivalent prior-good')
    expect(prompts).toContain('equivalent known-good')
    expect(prompts).toContain('repair pr')
  })
})
