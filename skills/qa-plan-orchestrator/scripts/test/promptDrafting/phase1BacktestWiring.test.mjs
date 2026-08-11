import { mkdtempSync, readFileSync, writeFileSync, mkdirSync, existsSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { buildPhase1ArtifactRequirements } from '../../lib/promptDrafting/phase1ArtifactRequirements.mjs'
import { buildPhase1Agents } from '../../lib/promptDrafting/phase1RequestBuilders.mjs'

const RELATED = `# Related Issues: BCIN-8194

## Linked Key Inventory

| relation | key | type | status |
| --- | --- | --- | --- |
| child | BCIN-7815 | Story | Done |
| child | BCDS-3814 | Story | Done |
| child | BCDA-10608 | Story | Done |
| child | BCIN-9107 | Story | Done |
| child | BCIN-9138 | Defect | Open |
| child | BCIN-9165 | Defect | Open |
| linked_internal_defect | DOC-832 | Story | Open |
`

const seedRunDir = () => {
  const runDir = mkdtempSync(join(tmpdir(), 'phase1-backtest-'))
  mkdirSync(join(runDir, 'context'), { recursive: true })
  writeFileSync(join(runDir, 'context', 'jira_related_issues_BCIN-8194.md'), RELATED, 'utf8')
  return runDir
}

const RUN = { has_supporting_artifacts: false }
const TASK = { requested_source_families: ['jira', 'github'] }

const promptFor = (agents, family) => agents.find((agent) => agent.agentId === family).prompt

describe('the default path is untouched — the brief\'s hard requirement', () => {
  const runDir = seedRunDir()

  it('renders jira and github requirements byte-identically with no backtest options', () => {
    for (const family of ['jira', 'github', 'confluence', 'figma']) {
      const withoutOption = buildPhase1ArtifactRequirements(family, 'BCIN-8194', '/run', false, false)
      const withInertOption = buildPhase1ArtifactRequirements(family, 'BCIN-8194', '/run', false, false, {
        linkedKeys: [],
        backtestExclusions: null,
      })
      expect(withInertOption).toBe(withoutOption)
    }
  })

  it('emits no backtest text and the FULL key set when the run carries no stamp', async () => {
    const agents = await buildPhase1Agents('BCIN-8194', runDir, RUN, TASK)
    const github = promptFor(agents, 'github')
    expect(github).not.toMatch(/BACKTEST/)
    // Every key from the artifact still reaches the search set: defects are
    // legitimate evidence about a LIVE feature, and this is a backtest mode,
    // not a policy change.
    for (const key of ['BCIN-7815', 'BCIN-9138', 'BCIN-9165', 'DOC-832']) {
      expect(github).toContain(key)
    }
    expect(promptFor(agents, 'jira')).not.toMatch(/BACKTEST/)
  })

  it('writes no cutoff ledger on a normal run', async () => {
    await buildPhase1Agents('BCIN-8194', runDir, RUN, TASK)
    expect(existsSync(join(runDir, 'context', 'backtest_cutoff_BCIN-8194.json'))).toBe(false)
  })
})

describe('a stamped backtest run cuts the key set and both prompts', () => {
  let runDir

  beforeEach(() => {
    runDir = seedRunDir()
    // The network boundary, and only that: the classification, the key
    // filtering and the prompt text are all real code under test.
    vi.stubGlobal('fetch', async (url) => String(url).includes('/comment') ? ({
      ok: true,
      status: 200,
      json: async () => ({ startAt: 0, total: 0, comments: [] }),
    }) : ({
      ok: true,
      status: 200,
      json: async () => ({
        isLast: true,
        issues: [
          { key: 'BCIN-8194', fields: { issuetype: { name: 'Feature' }, created: '2026-05-07T05:50:08.986-0400' } },
          { key: 'BCIN-7815', fields: { issuetype: { name: 'Story' }, created: '2026-03-25T10:29:32.682-0400' } },
          { key: 'BCDS-3814', fields: { issuetype: { name: 'Story' }, created: '2026-07-03T05:18:09.527-0400' } },
          { key: 'BCDA-10608', fields: { issuetype: { name: 'Story' }, created: '2026-07-13T04:44:37.347-0400' } },
          { key: 'BCIN-9107', fields: { issuetype: { name: 'Story' }, created: '2026-07-15T05:24:36.322-0400' } },
          { key: 'BCIN-9138', fields: { issuetype: { name: 'Defect' }, created: '2026-07-20T01:39:23.778-0400' } },
          { key: 'BCIN-9165', fields: { issuetype: { name: 'Defect' }, created: '2026-07-21T01:38:45.733-0400' } },
          { key: 'DOC-832', fields: { issuetype: { name: 'Story' }, created: '2026-07-21T17:39:24.846-0400' } },
        ],
      }),
    }))
    vi.stubEnv('JIRA_BASE_URL', 'https://jira.example.com')
    vi.stubEnv('JIRA_EMAIL', 'qa@example.com')
    vi.stubEnv('JIRA_API_TOKEN', 't0ken')
  })

  afterEach(() => {
    vi.unstubAllGlobals()
    vi.unstubAllEnvs()
  })

  const backtestTask = { ...TASK, backtest: { as_of: '2026-07-19', exclude_defects: false } }

  it('drops the three post-cutoff keys from the github search list', async () => {
    const agents = await buildPhase1Agents('BCIN-8194', runDir, RUN, backtestTask)
    const github = promptFor(agents, 'github')
    const searchLine = github.split('\n').find((line) => line.includes('resolved from that artifact at dispatch time'))
    expect(searchLine).toContain('"BCIN-7815"')
    expect(searchLine).toContain('"BCIN-9107"')
    expect(searchLine).not.toContain('"BCIN-9138"')
    expect(searchLine).not.toContain('"BCIN-9165"')
    expect(searchLine).not.toContain('"DOC-832"')
  })

  it('revokes the floor-not-ceiling licence by naming the excluded keys in the github prompt', async () => {
    const github = promptFor(await buildPhase1Agents('BCIN-8194', runDir, RUN, backtestTask), 'github')
    expect(github).toMatch(/BACKTEST CUTOFF/)
    expect(github).toMatch(/Do NOT search for these keys/)
    for (const key of ['BCIN-9138', 'BCIN-9165', 'DOC-832']) expect(github).toContain(key)
  })

  it('suppresses the defect root-cause prose in the jira prompt', async () => {
    const jira = promptFor(await buildPhase1Agents('BCIN-8194', runDir, RUN, backtestTask), 'jira')
    expect(jira).toMatch(/BACKTEST CUTOFF/)
    expect(jira).toMatch(/Do NOT write their root cause/)
    expect(jira).toContain('phase1_key_inventory_BCIN-8194.json')
    expect(jira).toContain('evidence_rows')
    expect(jira).toContain('quarantined_evidence_rows')
  })

  it('writes the ledger so the run is auditable as a backtest after the fact', async () => {
    await buildPhase1Agents('BCIN-8194', runDir, RUN, backtestTask)
    const ledger = JSON.parse(readFileSync(join(runDir, 'context', 'backtest_cutoff_BCIN-8194.json'), 'utf8'))
    expect(ledger.status).toBe('ok')
    expect(ledger.excluded_keys).toEqual(['BCIN-9138', 'BCIN-9165', 'DOC-832'])
    expect(ledger.rows).toHaveLength(8)
  })

  it('keeps the FULL key set and reports failure when the tree cannot be resolved', async () => {
    vi.stubGlobal('fetch', async () => ({ ok: false, status: 503, json: async () => ({}) }))
    const agents = await buildPhase1Agents('BCIN-8194', runDir, RUN, backtestTask)
    const ledger = JSON.parse(readFileSync(join(runDir, 'context', 'backtest_cutoff_BCIN-8194.json'), 'utf8'))
    expect(ledger.status).toBe('failed')
    // Not silently clean: the keys are still there, and the ledger says why.
    expect(promptFor(agents, 'github')).toContain('BCIN-9138')
    expect(ledger.failures[0].reason).toMatch(/HTTP 503/)
  })
})
