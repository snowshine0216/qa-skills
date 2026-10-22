import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'

const readRepoFile = (relativePath) =>
  readFileSync(resolve(process.cwd(), relativePath), 'utf8')

describe('reverification report template and reporter agent', () => {
  it('reverification template and reporter agent describe per-dossier object tables and credential source references', () => {
    const template = readRepoFile('skills/qa-browser-test/templates/reverification_report.md')
    const agent = readRepoFile('.claude/agents/qa-repro-reporter.agent.md')

    expect(template).toContain('Objects for this scenario')
    expect(agent).toContain('Objects for this scenario')
    expect(template).toContain('**Credential source:**')
    expect(agent).toContain('**Credential source:**')
    expect(template).toContain('redacted')
    expect(agent).toContain('redacted')
    expect(agent).toContain('inferred from evidence')
    expect(agent).toContain('derived_objects')
    expect(template).toContain('Test objects (all scenarios)')
    expect(template).toContain('Do not touch')
  })

  it('missing and unusable final clusters retain every failed or blocked scenario', () => {
    const template = readRepoFile('skills/qa-browser-test/templates/reverification_report.md')
    const agent = readRepoFile('.claude/agents/qa-repro-reporter.agent.md')

    for (const text of [template, agent]) {
      expect(text).toContain('qa-report-evidence/v1')
      expect(text).toContain('final report is absent or has no usable code/finding cluster headings')
      expect(text).toContain('fall back to the sidecar codes')
      expect(text).toContain('retain every failed or blocked scenario')
      expect(text).toContain('Cause status')
      expect(text).toContain('Reverification scope')
      expect(text).toContain('Unverified variants')
    }
  })

  it('treats legacy root-cause labels as claims and keeps representative retests scoped', () => {
    const template = readRepoFile('skills/qa-browser-test/templates/reverification_report.md')
    const agent = readRepoFile('.claude/agents/qa-repro-reporter.agent.md')

    for (const text of [template, agent]) {
      expect(text).toContain('prior claim')
      expect(text).toContain('does not verify another scenario')
      expect(text).toContain('object/data shape')
      expect(text).toContain('flags/permissions')
      expect(text).toContain('relevant history')
    }
  })

  it('keeps passed-step counts, completed checks, and proposed retests distinct and consistent', () => {
    const template = readRepoFile('skills/qa-browser-test/templates/reverification_report.md')
    const agent = readRepoFile('.claude/agents/qa-repro-reporter.agent.md')

    for (const text of [template, agent]) {
      expect(text).toContain('`steps_pass` is a passed-step count, never an executed-step count')
      expect(text).toContain('Name a completed check only from admitted `checks[]`')
      expect(text).toContain('Each scenario dossier repeats only its own proposal, never the full aggregated cluster proposal')
      expect(text).toContain('Completed: <named admitted checks or none>')
      expect(text).toContain('Proposed: <identical proposal text from Re-verify, including `dossier-only recommendation:` when applicable>')
      expect(text).toContain('Compute Unverified variants across all admitted evidence for the related run/finding family')
      expect(text).toContain('A directly checked scenario is not an unverified variant')
      expect(text).toContain('preserve its overall failed status')
      expect(text).toContain('reported/observed failure; reproducibility not established')
      expect(text).toContain('same-scenario failing retest')
      expect(text).toContain('State a passing-check/FAIL-status discrepancy explicitly')
      expect(text).toContain('Never transfer a check or retest result to another scenario')
      expect(text).not.toContain('otherwise name the sibling')
      expect(text).not.toContain('otherwise list the sibling')
      expect(text).toContain('Include only IDs that lack direct admitted verification or cited load-bearing equivalence across that family')
      expect(text).toContain('Never reuse another scenario\'s expected value, data, object, configuration, or history')
      expect(text).not.toContain('When the current sidecar lacks a value, state the missing value as unknown')
      expect(text).toContain('If neither admissible same-scenario source supplies a coordinate, state it as unknown and request a scenario-specific check; sidecar wins conflicts')
      expect(text).toContain('Before writing dossiers, determine each related finding-family\'s Unverified variants cell')
      expect(text).toContain('Copy that exact cell verbatim into every relevant dossier')
      expect(text).toContain('Do not recompute, invert, or rewrite the cell per dossier')
      expect(text).toContain('Object/data; Action; Permissions/flags; Relevant history; Named check')
      expect(text).toContain('Use only this scenario\'s admitted final-report or sidecar values')
      expect(text).toContain('Coordinate source precedence: sidecar wins status, checks, scope, and every coordinate it supplies')
      expect(text).toContain('Current-scenario admitted final-report text may supplement only a missing, nonconflicting coordinate when cited')
      expect(text).toContain('On conflict, keep the sidecar value and state the discrepancy')
      expect(text).not.toContain('`final_report.md` only for cluster names + conclusion language')
      expect(text).toContain('Choose exactly one scenario-specific proposed retest')
      expect(text).toContain('Copy identical proposal text into both **Re-verify** and Reverification scope `Proposed:`')
      expect(text).toContain('label it `dossier-only recommendation` in both places')
      expect(text).toContain('Before writing the cluster table, aggregate every included scenario\'s admitted sidecar `checks[]`')
      expect(text).not.toContain('`checks[]` or verification entries')
      expect(text).toContain('Do not promote final_report.md Verification Detail into completed scope')
      expect(text).toContain('Completed: <scenario ID + check ID/action + status entries, or none>')
      expect(text).toContain('The cluster row must not omit any completed check shown in one of its dossiers')
      expect(text).toContain('Then render `Proposed:` with scenario-specific recommendations')
      expect(text).toContain('Screenshot and evidence paths are sidecar-only')
      expect(text).toContain('Do not copy a path from final_report.md when it is absent from sidecar `evidence.key` and `evidence.galleryDir`')
    }
  })
})

it('requires standalone case prose for dossiers and every emitted detailed reproduction/resume manifest', () => {
  const contract = readRepoFile('skills/qa-browser-test/references/execution-findings/reporting.md')
  for (const phrase of ['one action per numbered step', 'Supporting Evidence', 'actual observed username',
    'intended', 'unknown', 'closed-book', 'original disposition', 'credential source']) expect(contract).toContain(phrase)
  for (const path of ['.claude/agents/qa-repro-reporter.agent.md', '.claude/agents/qa-run-summarizer.agent.md',
    'skills/qa-browser-test/templates/reverification_report.md']) {
    const text = readRepoFile(path)
    expect(text).toContain('references/execution-findings/reporting.md')
    expect(text).not.toContain('copy hosts, tokens, and passwords verbatim')
    expect(text).not.toContain('render `neutral` as ✅')
  }
})
