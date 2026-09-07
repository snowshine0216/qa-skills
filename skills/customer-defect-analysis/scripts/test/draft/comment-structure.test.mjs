import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'
import {
  ARTIFACT_ONLY_SCAFFOLD_HEADINGS,
  INTRODUCING_PR_HEADING,
  REPRODUCED_SCAFFOLD_HEADINGS,
  didNotReproDraftMeetsContract,
  markdownH2s,
  markdownH3s,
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
const JIRA_COMMENT_TEMPLATE = fileURLToPath(new URL('../../../templates/jira-comment-draft.md', import.meta.url))
const COMPLAINT_IDENTITY_MD = fileURLToPath(new URL('../../../references/complaint-identity.md', import.meta.url))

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

describe('markdownH3s', () => {
  it('returns ### titles in document order', () => {
    const markdown = '## Investigation result\n\n### Environment and fixture\n\nbody\n\n### Actual result\n'
    expect(markdownH3s(markdown)).toEqual([
      'Environment and fixture',
      'Actual result',
    ])
  })
})

const BCIN_REPRODUCED_DRAFT = [
  '## Investigation result',
  '**Result:** Reproduced on the ticket document. This is a product defect. It is **not a proven regression**.',
  '### Environment and fixture',
  'Environment and fixture details.',
  '### Detailed reproduction steps',
  '1. Replay the reported action.',
  '### Actual result',
  'Observed result.',
  '### Expected result',
  'Supported expected result.',
  '### Network findings',
  'No write-back request.',
  '### Discriminating control',
  'Disable lists columns; Required does not.',
  '### Code-path findings',
  'Required Filter On omits the Disable column list.',
  '### Deployment lineage',
  'Not established.',
  '### Regression assessment',
  '- `scopeDomain`: `product-code`',
  '- `changeStatus`: `no-regression-evidence`',
  '- `causalStatus`: `established`',
  '### Regression coverage gap',
  'No automated coverage for Required versus Disable Filter On.',
  '### Recommended ownership',
  'Evidence-backed team recommendation.',
  '### Recommended next engineering checks',
  '1. Run the next discriminating check.',
].join('\n')

const BCIN_ARTIFACT_ONLY_DRAFT = [
  '## Investigation result',
  'Artifact analysis complete; in-house reproduction skipped. This is **not a proven regression**.',
  '### Environment and fixture',
  'Reviewed attachment evidence.',
  '### In-house reproduction decision',
  'Skipped because the issue is mobile.',
  '### Actual result',
  'Observed customer artifact result.',
  '### Expected result',
  'Expected result from ticket evidence.',
  '### Network findings',
  'No network capture.',
  '### Discriminating control',
  'No in-house control.',
  '### Code-path findings',
  'Artifact findings.',
  '### Deployment lineage',
  'Not established.',
  '### Regression assessment',
  '- `scopeDomain`: `unresolved`',
  '- `changeStatus`: `unresolved`',
  '- `causalStatus`: `unresolved`',
  '### Regression coverage gap',
  'No automated coverage recorded.',
  '### Recommended ownership',
  'Team routing is unknown.',
  '### Recommended next engineering checks',
  '1. Obtain platform logs.',
].join('\n')

describe('reproduced draft contract', () => {
  it('accepts the BCIN-9758 investigation template with H3 sections', () => {
    expect(reproducedDraftMeetsContract(BCIN_REPRODUCED_DRAFT)).toBe(true)
  })

  it('requires Investigation result to state whether the defect is a proven regression', () => {
    const missing = BCIN_REPRODUCED_DRAFT.replace(
      'It is **not a proven regression**.',
      'Investigation finished.',
    )
    expect(reproducedDraftMeetsContract(missing)).toBe(false)
  })

  it('does not treat unfilled template HTML comments as a regression clarification', () => {
    const template = read(JIRA_COMMENT_TEMPLATE)
    expect(reproducedDraftMeetsContract(template)).toBe(false)

    const investigationComment = template.match(/<!--[\s\S]*?-->/)[0]
    expect(investigationComment).toMatch(/proven regression|suspected regression|not a proven regression/i)
    const unfilled = [
      '## Investigation result',
      investigationComment,
      ...REPRODUCED_SCAFFOLD_HEADINGS.flatMap((title) => [`### ${title}`, 'Placeholder body.']),
    ].join('\n')
    expect(reproducedDraftMeetsContract(unfilled)).toBe(false)
  })

  it('accepts an artifact-only scaffold with an explicit in-house skip reason', () => {
    expect(didNotReproDraftMeetsContract(BCIN_ARTIFACT_ONLY_DRAFT)).toBe(true)
  })

  it('requires the reproduced H3 scaffold in order', () => {
    expect(REPRODUCED_SCAFFOLD_HEADINGS).toEqual([
      'Environment and fixture',
      'Detailed reproduction steps',
      'Actual result',
      'Expected result',
      'Network findings',
      'Discriminating control',
      'Code-path findings',
      'Deployment lineage',
      'Regression assessment',
      'Regression coverage gap',
      'Recommended ownership',
      'Recommended next engineering checks',
    ])
    expect(ARTIFACT_ONLY_SCAFFOLD_HEADINGS[1]).toBe('In-house reproduction decision')
    expect(reproducedDraftMeetsContract(fixture('reproduced-env-only.md'), {
      changeStatus: 'no-regression-evidence',
    })).toBe(true)
  })

  it('accepts optional Related observation immediately after Discriminating control', () => {
    const withRelated = BCIN_REPRODUCED_DRAFT.replace(
      '### Discriminating control\nDisable lists columns; Required does not.\n',
      [
        '### Discriminating control',
        'Disable lists columns; Required does not.',
        '### Related observation',
        'Submit highlighting is a nearby-split observation, not the customer case.',
        '',
      ].join('\n'),
    )
    expect(reproducedDraftMeetsContract(withRelated)).toBe(true)
    expect(reproducedDraftMeetsContract(fixture('eval-12-bcda-11479-editor.md'))).toBe(true)
  })

  it('rejects Related observation anywhere except after Discriminating control', () => {
    const beforeControl = BCIN_REPRODUCED_DRAFT.replace(
      '### Discriminating control\n',
      '### Related observation\nNearby split.\n### Discriminating control\n',
    )
    expect(reproducedDraftMeetsContract(beforeControl)).toBe(false)
  })

  it('rejects the introducing PR heading when regression is not proven', () => {
    const markdown = fixture('reproduced-no-pr.md')
    expect(reproducedDraftMeetsContract(markdown, {
      changeStatus: 'suspected-regression',
      hasValidatedIntroducingPr: false,
    })).toBe(true)
    expect(markdownH2s(markdown)).not.toContain(INTRODUCING_PR_HEADING)
    expect(markdownH3s(markdown)).not.toContain(INTRODUCING_PR_HEADING)
  })

  it('rejects a reproduced draft that leads with RCA instead of investigation result', () => {
    const markdown = [
      '## Client cause',
      'AgXtab hides the handle.',
      BCIN_REPRODUCED_DRAFT,
    ].join('\n')
    expect(reproducedDraftMeetsContract(markdown)).toBe(false)
  })

  it('keeps introducing-change detail in regression assessment and rejects a separate PR heading', () => {
    const markdown = fixture('reproduced-regression.md')
    expect(reproducedDraftMeetsContract(markdown)).toBe(true)
    expect(reproducedDraftMeetsContract([
      markdown,
      '## Which PR introduced it, and why',
      'Should not appear outside Regression assessment.',
    ].join('\n'))).toBe(false)
  })

  it('rejects the PR heading for no-regression-evidence', () => {
    const markdown = [
      BCIN_REPRODUCED_DRAFT,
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
    expect(markdownH3s(markdown)).toContain('In-house reproduction decision')
    expect(markdownH3s(markdown)).toContain('Regression assessment')
    expect(markdownH2s(markdown)).not.toContain(INTRODUCING_PR_HEADING)
  })

  it('rejects a did-not-repro draft that still includes the PR heading', () => {
    const markdown = [
      BCIN_ARTIFACT_ONLY_DRAFT,
      '## Which PR introduced it, and why',
      'Should not appear.',
    ].join('\n')
    expect(didNotReproDraftMeetsContract(markdown)).toBe(false)
  })
})

describe('skill references name the contract', () => {
  it('jira-comment.md lists the rich reproduced headings in order', () => {
    expect(markdownH3s(read(JIRA_COMMENT_MD)).slice(0, REPRODUCED_SCAFFOLD_HEADINGS.length))
      .toEqual(REPRODUCED_SCAFFOLD_HEADINGS)
  })

  it('SKILL.md stage 3 points at jira-comment.md and names did-not-repro', () => {
    const skill = read(SKILL_MD)
    const stage3 = skill.slice(skill.indexOf('### 3. Draft'), skill.indexOf('### 4. Post'))
    expect(stage3).toContain('jira-comment.md')
    expect(stage3).toContain('Investigation result')
    expect(stage3).toMatch(/proven regression/)
    expect(stage3).toContain('How to reproduce in-house')
    expect(stage3).toContain('What we tried in-house')
    expect(stage3).not.toContain('renderCausalEvidenceSection')
    expect(stage3).not.toContain('Classification and causal evidence')
  })

  it('inspect.md hunts introducing PRs via strategyagile and gh search', () => {
    const inspect = read(INSPECT_MD)
    expect(inspect).toContain('strategyagile.md')
    expect(inspect).toContain('gh search prs')
    expect(inspect).toMatch(/introducing PR/i)
    expect(inspect).toContain('^ISSUE-KEY[;:]')
  })

  it('classify.md and jira-comment.md keep axes in the ledger and project them in Regression assessment', () => {
    const classify = read(CLASSIFY_MD)
    const jiraComment = read(JIRA_COMMENT_MD)
    expect(classify).toMatch(/scopeDomain/)
    expect(classify).toMatch(/changeStatus/)
    expect(classify).toMatch(/proven-regression/)
    expect(classify).toMatch(/comparedTo/)
    expect(classify).toMatch(/customer-complaint-contract/)
    expect(classify).toMatch(/contradictory[\s\S]{0,120}unresolved/i)
    expect(classify).toMatch(/causalStatus: established/)
    expect(classify).toContain('renderCausalEvidenceSection')
    expect(classify).toContain('analysis/causation.json')
    expect(jiraComment).toMatch(/Regression assessment/)
    expect(jiraComment).not.toContain('renderCausalEvidenceSection')
    expect(jiraComment).not.toMatch(/Classification and causal evidence/)
    expect(jiraComment).toMatch(/no separate introducing-PR heading/i)
    expect(jiraComment).toMatch(/match[\s\S]{0,80}changeStatus/i)
    expect(jiraComment).toMatch(/introducing/i)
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
    expect(inspect).toMatch(/comparedTo[\s\S]{0,80}customer-complaint-contract/)
    expect(read(COMPLAINT_IDENTITY_MD)).toMatch(/customer-complaint-contract/)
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

  it('requires Environment Password for used logins and keeps artifact-only credential-free', () => {
    const jiraComment = read(JIRA_COMMENT_MD)
    const reproduce = read(REPRODUCE_MD)
    const skill = read(SKILL_MD)
    const publish = read(PUBLISH_MD)
    const template = read(JIRA_COMMENT_TEMPLATE)
    const envSection = jiraComment.slice(
      jiraComment.indexOf('### Environment and fixture'),
      jiraComment.indexOf('### Detailed reproduction steps'),
    )
    expect(envSection).toMatch(/Password/)
    expect(envSection).toMatch(/User/)
    expect(jiraComment).toMatch(/tokens, cookies, API keys/i)
    expect(reproduce).toMatch(/logins/)
    expect(reproduce).toMatch(/never password/)
    expect(reproduce).toMatch(/Password/)
    expect(skill.slice(skill.indexOf('### 2. Reproduce'), skill.indexOf('### 3. Draft'))).toMatch(/logins/)
    expect(skill.slice(skill.indexOf('### 3. Draft'), skill.indexOf('### 4. Post'))).toMatch(/Password/)
    expect(publish).toMatch(/logins/)
    expect(publish).toMatch(/Environment passwords/)
    const reproducedVariant = template.slice(0, template.indexOf('# Artifact-only variant'))
    const artifactOnlyVariant = template.slice(template.indexOf('# Artifact-only variant'))
    expect(reproducedVariant).toMatch(/Password/)
    expect(reproducedVariant).toMatch(/\*\*In-house:\*\*/)
    expect(artifactOnlyVariant).not.toMatch(/Password/)
    const eval1 = JSON.parse(read(EVALS_JSON)).evals.find((item) => item.id === 1)
    expect(eval1.expectations.join('\n')).toMatch(/Password/)
  })

  it('evals require Investigation result and Regression assessment, not the generated classification dump', () => {
    const evals = JSON.parse(read(EVALS_JSON)).evals
    const dumped = JSON.stringify(evals)
    expect(dumped).not.toMatch(/Classification and causal evidence/)
    expect(dumped).not.toMatch(/exact generated Jira classification section/)

    const eval1 = evals.find((item) => item.id === 1)
    const eval1Contract = eval1.expectations.join('\n')
    expect(eval1Contract).toMatch(/Investigation result/)
    expect(eval1Contract).toMatch(/Regression assessment/)
    expect(eval1Contract).toMatch(/ledger axes|axes projection/)

    const eval2 = evals.find((item) => item.id === 2)
    expect(eval2.expected_output).toMatch(/Regression assessment/)
    expect(eval2.expected_output).toMatch(/no separate introducing-PR heading/i)
    expect(eval2.expectations.join('\n')).toMatch(/comparedTo/)
    expect(eval2.expectations.join('\n')).toMatch(/customer-complaint-contract/)
  })

  it('evals 10 and 11 cover Hilton contamination and equivalent customer-contract regression', () => {
    const evals = JSON.parse(read(EVALS_JSON)).evals
    const eval10 = evals.find((item) => item.id === 10)
    const eval11 = evals.find((item) => item.id === 11)
    expect(eval10.prompt).toMatch(/Iconic KPI/i)
    expect(eval10.prompt).toMatch(/documentID/)
    expect(eval10.expected_output).toMatch(/nearby-split/)
    expect(eval10.expected_output).toMatch(/not a proven regression/)
    expect(eval10.expectations.join('\n')).toMatch(/borrowed/i)
    expect(eval10.expectations.join('\n')).toMatch(/3337/)
    expect(eval11.prompt).toMatch(/customer-complaint-contract/)
    expect(eval11.expected_output).toMatch(/proven-regression/)
    expect(eval11.expectations.join('\n')).toMatch(/comparedTo/)
  })

  it('eval 10 and 11 drafts pin contamination versus equivalent regression wording', () => {
    const eval10 = fixture('eval-10-hilton-nearby-split.md')
    const eval11 = fixture('eval-11-equivalent-regression.md')
    expect(eval10).toMatch(/not a proven regression/i)
    expect(eval10).toMatch(/borrowed/i)
    expect(eval10).not.toMatch(/3337/)
    expect(eval10).toMatch(/nearby/)
    expect(eval11).toMatch(/proven regression/i)
    expect(eval11).toMatch(/changeStatus/)
    expect(eval11).toMatch(/proven-regression/)
    expect(eval11).toMatch(/customer-complaint-contract/)
    expect(markdownH2s(eval11)).not.toContain(INTRODUCING_PR_HEADING)
    expect(markdownH3s(eval11)).not.toContain(INTRODUCING_PR_HEADING)
  })
})
