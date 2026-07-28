import { describe, expect, it, beforeEach, afterEach, vi } from 'vitest'
import { mkdirSync, mkdtempSync, readFileSync, rmSync, existsSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { applyEvidenceReuse } from '../../lib/evidence/applyEvidenceReuse.mjs'

const FID = 'BCIN-8194'

let root, runsRoot, sourceRunDir, targetRunDir, logs

const write = (dir, name, body) => {
  mkdirSync(join(dir, name).replace(/\/[^/]+$/, ''), { recursive: true })
  writeFileSync(join(dir, name), body)
}

function seedSourceRun(id, { skip = [] } = {}) {
  const dir = join(runsRoot, id)
  mkdirSync(join(dir, 'context'), { recursive: true })
  const files = {
    [`context/jira_issue_${FID}.md`]: '# jira issue\nbody',
    [`context/jira_related_issues_${FID}.md`]: '# related',
    [`context/confluence_design_${FID}.md`]: '# design',
    [`context/design_contracts_${FID}.md`]: '# contracts',
    [`context/figma_metadata_${FID}.md`]: '# figma',
    [`context/github_diff_${FID}.md`]: '# diff',
    [`context/github_traceability_${FID}.md`]: '# traceability',
    [`context/wiki_knowledge_${FID}.md`]: '# wiki',
    'phase1_jira_output.md': 'jira output',
    'phase1_confluence_output.md': 'confluence output',
    'phase1_figma_output.md': 'figma output',
    'phase1_github_output.md': 'github output',
  }
  for (const [name, body] of Object.entries(files)) {
    if (skip.includes(name)) continue
    write(dir, name, body)
  }
  mkdirSync(join(dir, 'context', `sibling_plans_${FID}`), { recursive: true })
  writeFileSync(join(dir, 'context', `sibling_plans_${FID}`, '_fetch.json'), '{}')
  return dir
}

beforeEach(() => {
  root = mkdtempSync(join(tmpdir(), 'evidence-reuse-'))
  runsRoot = join(root, 'output', 'qa-plan-orchestrator', FID, 'runs')
  sourceRunDir = seedSourceRun('20260727T111947Z-b9510658')
  targetRunDir = join(runsRoot, '20260728T090000Z-aaaaaaaa')
  mkdirSync(join(targetRunDir, 'context'), { recursive: true })
  logs = []
  vi.spyOn(console, 'log').mockImplementation((m) => logs.push(String(m)))
})

afterEach(() => {
  vi.restoreAllMocks()
  rmSync(root, { recursive: true, force: true })
})

const ctx = (dir, name) => join(dir, 'context', name)

describe('applyEvidenceReuse — the copy', () => {
  it('carries the three reusable families forward byte-for-byte', async () => {
    await applyEvidenceReuse({
      featureId: FID, runDir: targetRunDir, sourceRef: '20260727T111947Z-b9510658', run: {},
    })

    for (const name of [
      `jira_issue_${FID}.md`, `jira_related_issues_${FID}.md`,
      `confluence_design_${FID}.md`, `design_contracts_${FID}.md`,
      `figma_metadata_${FID}.md`,
    ]) {
      expect(readFileSync(ctx(targetRunDir, name), 'utf8')).toBe(readFileSync(ctx(sourceRunDir, name), 'utf8'))
    }
    for (const name of ['phase1_jira_output.md', 'phase1_confluence_output.md', 'phase1_figma_output.md']) {
      expect(readFileSync(join(targetRunDir, name), 'utf8')).toBe(readFileSync(join(sourceRunDir, name), 'utf8'))
    }
  })

  // These are the measurement and the moving target. Copying either would make
  // the backtest cohort meaningless in a way nothing downstream could detect.
  it('never copies retrieval output or GitHub change impact', async () => {
    await applyEvidenceReuse({
      featureId: FID, runDir: targetRunDir, sourceRef: '20260727T111947Z-b9510658', run: {},
    })

    expect(existsSync(ctx(targetRunDir, `wiki_knowledge_${FID}.md`))).toBe(false)
    expect(existsSync(ctx(targetRunDir, `sibling_plans_${FID}`))).toBe(false)
    expect(existsSync(ctx(targetRunDir, `github_diff_${FID}.md`))).toBe(false)
    expect(existsSync(ctx(targetRunDir, `github_traceability_${FID}.md`))).toBe(false)
    expect(existsSync(join(targetRunDir, 'phase1_github_output.md'))).toBe(false)
  })

  it('stamps the reuse manifest onto run.json so the cohort can tell the runs apart', async () => {
    const run = {}
    await applyEvidenceReuse({
      featureId: FID, runDir: targetRunDir, sourceRef: '20260727T111947Z-b9510658', run,
    })

    expect(run.evidence_reused_from).toBe('20260727T111947Z-b9510658')
    expect(run.evidence_reuse.families_reused).toEqual(['jira', 'confluence', 'figma'])
    expect(run.evidence_reuse.families_refetched).toEqual([])
    expect(run.evidence_reuse.files).toContain(`context/jira_issue_${FID}.md`)
  })

  it('logs what was carried forward and what will be re-fetched', async () => {
    await applyEvidenceReuse({
      featureId: FID, runDir: targetRunDir, sourceRef: '20260727T111947Z-b9510658', run: {},
    })
    const text = logs.join('\n')
    expect(text).toMatch(/jira, confluence, figma/)
    expect(text).toMatch(/github/)
  })
})

describe('applyEvidenceReuse — partial and absent sources', () => {
  it('re-fetches a family whose source artifacts are incomplete, and says which are missing', async () => {
    rmSync(ctx(sourceRunDir, `design_contracts_${FID}.md`))
    const run = {}

    await applyEvidenceReuse({
      featureId: FID, runDir: targetRunDir, sourceRef: '20260727T111947Z-b9510658', run,
    })

    expect(run.evidence_reuse.families_reused).toEqual(['jira', 'figma'])
    expect(run.evidence_reuse.families_refetched).toContain('confluence')
    // Half a family's evidence is worse than none: the gaps read as real absences.
    expect(existsSync(ctx(targetRunDir, `confluence_design_${FID}.md`))).toBe(false)
    expect(logs.join('\n')).toContain(`design_contracts_${FID}.md`)
  })

  it('refuses a source run that does not exist, by name', async () => {
    await expect(applyEvidenceReuse({
      featureId: FID, runDir: targetRunDir, sourceRef: 'nope-does-not-exist', run: {},
    })).rejects.toThrow(/EVIDENCE_REUSE_SOURCE_NOT_FOUND.*nope-does-not-exist/s)
  })

  it('refuses to reuse a run from itself', async () => {
    await expect(applyEvidenceReuse({
      featureId: FID, runDir: targetRunDir, sourceRef: '20260728T090000Z-aaaaaaaa', run: {},
    })).rejects.toThrow(/EVIDENCE_REUSE_SELF_REFERENCE/)
  })

  it('resolves `latest` to the newest OTHER run directory', async () => {
    seedSourceRun('20260726T000000Z-older')
    const run = {}
    await applyEvidenceReuse({ featureId: FID, runDir: targetRunDir, sourceRef: 'latest', run })
    expect(run.evidence_reused_from).toBe('20260727T111947Z-b9510658')
  })

  it('never overwrites an artifact the target run already has', async () => {
    write(targetRunDir, `context/jira_issue_${FID}.md`, 'ALREADY HERE')
    await applyEvidenceReuse({
      featureId: FID, runDir: targetRunDir, sourceRef: '20260727T111947Z-b9510658', run: {},
    })
    expect(readFileSync(ctx(targetRunDir, `jira_issue_${FID}.md`), 'utf8')).toBe('ALREADY HERE')
  })
})
