import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { spawnSync } from 'node:child_process'
import { afterEach, describe, expect, it } from 'vitest'
import { BASH_TIMEOUT_MS, NODE_TIMEOUT_MS } from '../../../../../test-support/childTimeouts.mjs'
import { preflightPaths } from '../../lib/publish/causation-preflight.mjs'
import { compactDraft } from '../draft/compact-draft.mjs'
import { writeReproduceWorkspace } from './reproduce-fixtures.mjs'
import { enhancementWorkspace } from './enhancement-fixtures.mjs'

const temps = []
function workspace() {
  const root = mkdtempSync(join(tmpdir(), 'cda-compact-'))
  temps.push(root)
  writeReproduceWorkspace(root)
  const findingsPath = join(root, 'analysis/jira-comment.md')
  writeFileSync(findingsPath, compactDraft())
  return { root, findingsPath, causationPath: join(root, 'analysis/causation.json') }
}
function change(w, name, transform) {
  const path = join(w.root, 'analysis', name)
  writeFileSync(path, JSON.stringify(transform(JSON.parse(readFileSync(path, 'utf8')))))
}
afterEach(() => { for (const root of temps.splice(0)) rmSync(root, { recursive: true, force: true }) })

describe('compact full publish boundary', () => {
  it('accepts concise code/build/ownership with all coherent v2 evidence through the API and CLI', () => {
    const w = workspace()
    expect(preflightPaths(w).toString()).toBe(compactDraft())
    const result = spawnSync(process.execPath, ['skills/customer-defect-analysis/scripts/lib/publish/causation-preflight.mjs', w.findingsPath, w.causationPath], { encoding: 'utf8', timeout: NODE_TIMEOUT_MS })
    expect(result.status, result.stderr).toBe(0)
    expect(result.stdout).toBe(compactDraft())
  })
  it.each([
    ['object-selection.json', /object selection/], ['runtime-evidence.json', /runtime evidence/],
    ['reproduction-equivalence.json', /reproduction equivalence/], ['smoking-gun.json', /smoking gun/],
    ['deployment-lineage.json', /deployment lineage/], ['attachment-review.json', /attachment review/],
    ['complaint-contract.json', /complaint contract/],
  ])('retains the required %s gate', (file, error) => {
    const w = workspace()
    rmSync(join(w.root, 'analysis', file))
    expect(() => preflightPaths(w)).toThrow(error)
  })
  it.each([
    ['reproduction-equivalence.json', (v) => ({ ...v, outcome: 'nearby-split' }), /equivalence/],
    ['object-selection.json', (v) => ({ ...v, adequacyRationale: { statement: 'ok', evidence: [] } }), /adequacy/],
    ['causation.json', (v) => ({ ...v, scopeDomain: 'unsupported-capability' }), /unsupportedCapabilityEvidence/],
    ['causation.json', (v) => ({ ...v, causalStatus: 'established' }), /causalStatus|established/],
    ['causation.json', (v) => ({ ...v, candidateChanges: [{ url: 'https://github.com/a/b/pull/1', role: 'introducing' }] }), /introducing/],
  ])('retains invalid %s evidence gates', (file, transform, error) => {
    const w = workspace()
    change(w, file, transform)
    expect(() => preflightPaths(w)).toThrow(error)
  })
  it('rejects build mismatch and nonexistent deployment evidence', () => {
    const w = workspace()
    writeFileSync(w.findingsPath, compactDraft().replace('11.6.0700.00397J', '11.6.0600.00000'))
    expect(() => preflightPaths(w)).toThrow(/build|version/)
    writeFileSync(w.findingsPath, compactDraft())
    rmSync(join(w.root, 'analysis/library-status.json'))
    expect(() => preflightPaths(w)).toThrow()
  })
  it('accepts compact artifact-only enhancement and preserves Story, Scope Verdict and skip decision', () => {
    const w = enhancementWorkspace()
    temps.push(w.root)
    const markdown = compactDraft({ artifactOnly: true,
      title: '## BI-1421 — Grouped visualizations',
      summary: 'BI-1421 Story · Customer enhancement. needs-scope-review: Missing confirmed ownership. This is not a proven regression.',
      sections: { Environment: 'Captured Google Sheets request reviewed; no environment login was used.',
        'Assessment and next action': 'Ownership remains unconfirmed. Needs scope review should confirm requested grouping; no runtime verification is claimed.\n1. Confirm scope and assign an owner for supported capability review.' },
    }).replace(/### Code-path finding[\s\S]*?(?=### Assessment)/, '')
    writeFileSync(w.findingsPath, markdown)
    expect(preflightPaths(w).toString()).toBe(markdown)
    writeFileSync(w.findingsPath, markdown.replace('Story', 'Defect'))
    expect(() => preflightPaths(w)).toThrow(/Enhancement draft/)
  })
  it('rejects an environment URL with an unverified suffix and inconsistent captured builds', () => {
    const w = workspace()
    writeFileSync(w.findingsPath, compactDraft().replace('/MicroStrategyLibrary', '/MicroStrategyLibrary-other'))
    expect(() => preflightPaths(w)).toThrow(/Environment URL/)
    writeFileSync(w.findingsPath, compactDraft())
    change(w, 'library-status.json', (v) => ({ ...v, webVersion: '11.6.0000.00000' }))
    expect(() => preflightPaths(w)).toThrow(/captured|version|build/)
  })
  it('retains candidate-hunt validation while accepting concise useful follow-up', () => {
    const w = workspace()
    change(w, 'causation.json', (v) => ({ ...v, changeStatus: 'suspected-regression' }))
    writeFileSync(w.findingsPath, compactDraft().replaceAll('not a proven regression', 'suspected regression'))
    expect(() => preflightPaths(w)).toThrow(/candidate hunt is required/)
  })
  it('supports unknown ownership through a useful lookup without metadata inventory', () => {
    const w = workspace()
    change(w, 'team-routing.json', (v) => ({ ...v, recommendedTeam: 'unknown', confidence: 'unknown',
      nextLookup: 'Which team owns the selector-update integration?' }))
    expect(() => preflightPaths(w)).toThrow(/ownership lookup/)
    writeFileSync(w.findingsPath, compactDraft({ sections: {
      'Assessment and next action': 'No equivalent prior build was checked. Ownership remains unconfirmed.\n1. Identify the owning team through CODEOWNERS and confirm the supported update method.',
    } }))
    expect(() => preflightPaths(w)).not.toThrow()
  })

  it('preserves byte-exact legacy code, deployment and ownership projections', () => {
    const w = workspace()
    writeReproduceWorkspace(w.root)
    const original = readFileSync(w.findingsPath, 'utf8')
    expect(() => preflightPaths(w)).not.toThrow()
    for (const heading of ['Code-path findings', 'Deployment lineage', 'Recommended ownership']) {
      writeFileSync(w.findingsPath, original.replace(`### ${heading}\n`, `### ${heading}\n<!-- hidden extra -->\n`))
      expect(() => preflightPaths(w)).toThrow(/exactly match/)
    }
  })
  it('prints compact wiki through the real dry-run publish entrypoint without exposing injected credentials', { timeout: 65000 }, () => {
    const w = workspace()
    const env = Object.fromEntries(Object.entries(process.env).filter(([key]) => !/^JIRA_|^CDA_CURL$/.test(key)))
    const result = spawnSync('bash', ['skills/customer-defect-analysis/scripts/run.sh', 'publish', '--issue', 'ISSUE-1',
      '--findings', w.findingsPath, '--causation', w.causationPath, '--dry-run'], { encoding: 'utf8', timeout: BASH_TIMEOUT_MS, env: { ...env, JIRA_API_TOKEN: 'fixture-only-token', JIRA_BASE_URL: 'https://example.atlassian.net', JIRA_USER_EMAIL: 'fixture@example.com' } })
    expect(result.status, result.stderr).toBe(0)
    expect(result.stdout).toContain('Steps to reproduce')
    expect(result.stdout).not.toMatch(/Password:|fixture-only-token/)
  })

  it('accepts a complete candidate hunt without requiring the verbatim stale SE check', () => {
    const w = workspace()
    change(w, 'causation.json', (v) => ({ ...v, changeStatus: 'suspected-regression' }))
    writeFileSync(w.findingsPath, compactDraft().replaceAll('not a proven regression', 'suspected regression'))
    mkdirSync(join(w.root, 'analysis/candidate-hunt'))
    for (const name of ['ticket-key-search.txt', 'file-blame.txt']) {
      writeFileSync(join(w.root, 'analysis/candidate-hunt', name), 'sanitized command output')
    }
    writeFileSync(join(w.root, 'analysis/candidate-hunt.json'), JSON.stringify({ status: 'complete',
      ticketKeySearch: { command: 'gh search prs "ISSUE-1"', outcome: 'empty', evidence: 'analysis/candidate-hunt/ticket-key-search.txt' },
      fileBlame: { command: 'git log -S bindSelectedRow -- widgets/InfoWindow.js', outcome: 'hits', evidence: 'analysis/candidate-hunt/file-blame.txt' },
    }))
    expect(() => preflightPaths(w)).not.toThrow()
    rmSync(join(w.root, 'analysis/candidate-hunt/file-blame.txt'))
    expect(() => preflightPaths(w)).toThrow()
  })

  it('keeps intake mode authoritative and allows no code section only when analysis is unresolved', () => {
    const w = workspace()
    writeFileSync(w.findingsPath, compactDraft({ artifactOnly: true }))
    expect(() => preflightPaths(w)).toThrow(/persisted intake mode/)
    const markdown = compactDraft().replace(/### Code-path finding[\s\S]*?(?=### Assessment)/, '')
    writeFileSync(w.findingsPath, markdown)
    expect(() => preflightPaths(w)).toThrow(/validated path or symbol/)
    change(w, 'smoking-gun.json', (v) => ({ status: 'unresolved', evidence: v.evidence,
      nextLookup: 'Which component binds the selected Revenue row to the information window?' }))
    expect(() => preflightPaths(w)).not.toThrow()
  })

  it('matches each used environment to its own project rather than accepting swapped project names', () => {
    const w = workspace()
    change(w, 'repro-status.json', (v) => ({ ...v, logins: [...v.logins,
      { env: 'ticket-env', url: 'https://customer.example/Library', project: 'Customer Project', user: 'customer' }] }))
    const environment = 'https://tec-l-1183620.labs.microstrategy.com/MicroStrategyLibrary\nProject: Customer Project\n'
      + 'https://customer.example/Library\nProject: MicroStrategy Tutorial\nLibrary: 11.6.0700.00397J | iServer: 11.6.0700.00500'
    writeFileSync(w.findingsPath, compactDraft({ sections: { Environment: environment } }))
    expect(() => preflightPaths(w)).toThrow(/Project does not match/)
    const corrected = environment.replace('Project: Customer Project', 'Project: Temporary')
      .replace('Project: MicroStrategy Tutorial', 'Project: Customer Project').replace('Project: Temporary', 'Project: MicroStrategy Tutorial')
    writeFileSync(w.findingsPath, compactDraft({ sections: { Environment: corrected } }))
    expect(() => preflightPaths(w)).not.toThrow()
  })

})
