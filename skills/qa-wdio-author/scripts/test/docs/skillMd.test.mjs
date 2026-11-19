import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import { dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { USAGE } from '../../lib/cli/parseArgs.mjs'

const SKILL_ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..', '..')
const SKILL_MD = resolve(SKILL_ROOT, 'SKILL.md')
const COMMAND = 'bash skills/qa-wdio-author/scripts/run.sh'

const HALT_TOKENS = [
  'inputs-unconfirmed',
  'analysis-unconfirmed',
  'plan-unconfirmed',
  'bind-unconfirmed',
  'ci-job-unconfirmed',
]

const REFERENCE_POINTERS = [
  'references/halt.md',
  'references/stage-legend.md',
  'references/automation-contract.md',
  'references/local-green.md',
  'references/ci-green.md',
]

const AUTHOR_WORK_ARTIFACTS = [
  'spawn_manifest_author.json',
  'author.prompt.txt',
  'author_spawn_receipt.json',
  'author_coverage_receipt.json',
  'author-diff.txt',
  'author-validation.json',
]

const FORBIDDEN = [
  'A1–A10',
  'TEST_SPAWN_OUTPUT_MODE',
  'proving-run-blockers.md',
  'authoring-targets.md',
  'BCED',
  'ItemInfo',
  'homeDashboard',
  'u6btx',
]

describe('qa-wdio-author SKILL.md generic contract', () => {
  const skill = readFileSync(SKILL_MD, 'utf8')

  it('keeps user-invoked frontmatter and the run.sh command', () => {
    expect(skill).toMatch(/^---\n[\s\S]*disable-model-invocation: true/m)
    expect(skill).toContain(`command: ${COMMAND}`)
    expect(skill).toContain(COMMAND)
  })

  // harness-scorecard SPEC-unit-details §2.5: every PR the skill creates is on file.
  it('makes record-pr mandatory for a PR opened outside the pr stage and points to its reference', () => {
    expect(skill).toContain(`${COMMAND} record-pr <FEATURE> --run <run-id> --url <PR url>`)
    expect(skill).toMatch(/outside the `pr` stage[^\n]*mandatory|mandatory[^\n]*outside the `pr` stage/i)
    expect(skill).toContain('references/record-pr.md')
  })

  it('stays concise and does not duplicate the stage-legend table', () => {
    expect(skill.split('\n').length).toBeLessThan(200)
    expect(skill).not.toMatch(/\| Stage \| Label \|/)
    expect(skill).not.toMatch(/## Stages \(A1/)
  })

  it('documents CLI usage matching parseArgs USAGE without alias names', () => {
    expect(USAGE).toContain('<FEATURE>')
    expect(USAGE).toContain('--env <alias>')
    expect(USAGE).toContain('--env-url')
    expect(USAGE).toContain('--user')
    expect(USAGE).toContain('--password-env')
    expect(USAGE).toContain('--supersede-run')
    expect(USAGE).toContain('--approve-plan')
    expect(USAGE).toContain('--plan-feedback FEEDBACK_FILE')
    expect(USAGE).toContain('--resume')
    expect(USAGE).toContain('--run-id')
    expect(skill).toContain('--env <alias>')
    expect(skill).toContain('--env-url')
    expect(skill).toContain('--user')
    expect(skill).toContain('--password-env')
    expect(skill).toContain('--supersede-run')
    expect(skill).toContain('--approve-plan')
    expect(skill).toContain('--plan-feedback FEEDBACK_FILE')
    expect(skill).toContain('--resume')
    expect(skill).toContain('--run-id')
    expect(skill).toContain('<FEATURE>')
  })

  it('orders analyze then plan then bind, with empty-requirements skip', () => {
    expect(skill).toMatch(/analyze\s*→\s*plan\s*→\s*bind/)
    expect(skill).toContain('binding_requirements')
    expect(skill).toContain('not_applicable')
  })

  it('names the halt taxonomy and fail exits', () => {
    for (const token of HALT_TOKENS) {
      expect(skill, token).toContain(token)
    }
    expect(skill).toMatch(/exit \*\*5\*\*|exit 5/)
    expect(skill).toMatch(/exit \*\*3\*\*|exit 3/)
    expect(skill).toMatch(/local-red/i)
    expect(skill).toMatch(/CI-red|ci-red/i)
    expect(skill).toContain('HALT_REASON:')
  })

  it('attests --approve-plan against the contract digest, not markdown bytes', () => {
    expect(skill).toContain('--approve-plan')
    expect(skill).toContain('ledger/automation_contract.json')
    expect(skill).toMatch(/contract digest|digest of the canonical \*\*contract\*\*|canonical contract digest/i)
    expect(skill).toMatch(/markdown/)
    expect(skill).toMatch(/usage exit 1|usage exit \*\*1\*\*/)
  })

  it('documents planner and implementer spawn, receipts, and resume', () => {
    expect(skill).toContain('SPAWN_MANIFEST:')
    expect(skill).toContain('qa-wdio-planner')
    expect(skill).toContain('implementer')
    expect(skill).toContain('args.task')
    expect(skill).toContain('verbatim')
    expect(skill).toContain('dispatch_receipt_path')
    expect(skill).toContain('docs/reference/grok-subagent-dispatch.md')
    expect(skill).toContain('--resume')
  })

  it('points at halt, stage-legend, contract, local-green, and ci-green', () => {
    for (const pointer of REFERENCE_POINTERS) {
      expect(skill, pointer).toContain(pointer)
    }
  })

  it('documents the primary-checkout output layout and skill-managed worktree', () => {
    expect(skill).toContain('output/qa-wdio-author/<FEATURE>/runs/<run-id>/')
    expect(skill).toContain('ledger/automation_contract.json')
    expect(skill).toContain('work/automation_plan.md')
    expect(skill).toContain('spawn_manifest_analyze.json')
    for (const name of AUTHOR_WORK_ARTIFACTS) {
      expect(skill, name).toContain(name)
    }
    expect(skill).toContain('WEB_DOSSIER_ROOT')
    expect(skill).toContain('QA_WDIO_WORKTREE')
    expect(skill).toMatch(/Documents/)
  })

  it('does not contain tracer-era paths, aliases, or spawn test hooks', () => {
    for (const needle of FORBIDDEN) {
      expect(skill, needle).not.toContain(needle)
    }
  })

  it('routes v2 schema and feedback to references and names the QPO sidecar default', () => {
    expect(skill).toContain('wdio-author-contract/v2')
    expect(skill).toContain('wdio-author-contract/v3')
    expect(skill).toMatch(/never upgraded in place|never upgrade in place/)
    expect(skill).toContain('qa_automation_requirements.json')
    expect(skill).toContain('context/automation_requirements.json')
    expect(skill).toContain('author_coverage_receipt.json')
    expect(skill).toMatch(/--plan-feedback FEEDBACK_FILE/)
    expect(skill).toMatch(/never approves/)
    expect(skill).not.toMatch(/sole case source/)
    expect(skill).not.toMatch(/1:1 copy/)
    expect(skill).not.toMatch(/preserve that extract 1:1/)
  })

  it('keeps every contract path including declared_changes under tests/wdio/', () => {
    const contract = readFileSync(resolve(SKILL_ROOT, 'references', 'automation-contract.md'), 'utf8')
    const planner = readFileSync(resolve(SKILL_ROOT, 'references', 'planner-task.md'), 'utf8')
    expect(contract).not.toMatch(/another output/)
    expect(planner).not.toMatch(/another output/)
    expect(contract).toContain('ALL contract paths including `declared_changes` stay under `tests/wdio/`')
    expect(planner).toContain('ALL contract paths including `declared_changes` stay under `tests/wdio/`')
  })
})
