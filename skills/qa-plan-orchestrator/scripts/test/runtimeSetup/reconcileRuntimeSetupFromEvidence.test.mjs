import { describe, it, expect, afterEach } from 'vitest'
import { mkdtempSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { reconcileRuntimeSetupFromEvidence } from '../../lib/runtimeSetup/reconcileRuntimeSetupFromEvidence.mjs'

const FEATURE_ID = 'BCIN-9016'

function blockedConfluenceDocument() {
  return {
    ok: false,
    feature_id: FEATURE_ID,
    setup_entries: [
      {
        source_family: 'jira',
        approved_skill: 'jira-cli',
        availability_validation: 'jira me',
        auth_validation: 'jira returned success',
        status: 'pass',
        route_approved: true,
        blockers: '—',
        reference_classifications: ['primary'],
      },
      {
        source_family: 'confluence',
        approved_skill: 'confluence',
        availability_validation: 'confluence spaces',
        auth_validation: 'failed',
        status: 'blocked',
        route_approved: false,
        blockers: 'command failed',
        reference_classifications: ['primary'],
      },
    ],
    has_supporting_artifacts: false,
    warnings: [],
    failures: ['Runtime setup for confluence must have pass status.'],
  }
}

describe('reconcileRuntimeSetupFromEvidence', () => {
  let runDir

  afterEach(() => {
    if (runDir) rmSync(runDir, { recursive: true, force: true })
  })

  it('flips the confluence row to pass after a non-empty phase1 design artifact', async () => {
    runDir = mkdtempSync(join(tmpdir(), 'reconcile-setup-'))
    const contextDir = join(runDir, 'context')
    mkdirSync(contextDir, { recursive: true })
    writeFileSync(
      join(contextDir, `runtime_setup_${FEATURE_ID}.json`),
      `${JSON.stringify(blockedConfluenceDocument(), null, 2)}\n`,
    )
    writeFileSync(
      join(contextDir, `runtime_setup_${FEATURE_ID}.md`),
      '# Runtime Setup — BCIN-9016\n\n| confluence | confluence | confluence spaces | failed | blocked | false | command failed |\n',
    )
    writeFileSync(join(contextDir, `confluence_design_${FEATURE_ID}.md`), '# Design\nFetched with confluence read.\n')

    const result = await reconcileRuntimeSetupFromEvidence({ featureId: FEATURE_ID, runDir })
    const confluence = result.setup_entries.find((entry) => entry.source_family === 'confluence')
    expect(confluence).toMatchObject({
      status: 'pass',
      route_approved: true,
      blockers: '—',
    })
    expect(result.ok).toBe(true)

    const saved = JSON.parse(readFileSync(join(contextDir, `runtime_setup_${FEATURE_ID}.json`), 'utf8'))
    expect(saved.setup_entries.find((entry) => entry.source_family === 'confluence')).toMatchObject({
      status: 'pass',
      route_approved: true,
      blockers: '—',
    })
    const md = readFileSync(join(contextDir, `runtime_setup_${FEATURE_ID}.md`), 'utf8')
    expect(md).toMatch(/\| confluence \| confluence \|/)
    expect(md).toMatch(/\| pass \| true \| — \|/)
    expect(md).not.toMatch(/command failed/)
  })

  it('leaves the setup snapshot alone when the design artifact is missing or empty', async () => {
    runDir = mkdtempSync(join(tmpdir(), 'reconcile-setup-empty-'))
    const contextDir = join(runDir, 'context')
    mkdirSync(contextDir, { recursive: true })
    const original = blockedConfluenceDocument()
    writeFileSync(join(contextDir, `runtime_setup_${FEATURE_ID}.json`), `${JSON.stringify(original, null, 2)}\n`)
    writeFileSync(join(contextDir, `confluence_design_${FEATURE_ID}.md`), '   \n')

    const result = await reconcileRuntimeSetupFromEvidence({ featureId: FEATURE_ID, runDir })
    expect(result).toBeNull()
    const saved = JSON.parse(readFileSync(join(contextDir, `runtime_setup_${FEATURE_ID}.json`), 'utf8'))
    expect(saved.setup_entries.find((entry) => entry.source_family === 'confluence').status).toBe('blocked')
  })

  it('returns null and does not throw when runtime_setup JSON is malformed', async () => {
    runDir = mkdtempSync(join(tmpdir(), 'reconcile-setup-bad-json-'))
    const contextDir = join(runDir, 'context')
    mkdirSync(contextDir, { recursive: true })
    writeFileSync(join(contextDir, `confluence_design_${FEATURE_ID}.md`), '# Design\nFetched.\n')
    writeFileSync(join(contextDir, `runtime_setup_${FEATURE_ID}.json`), '{not json')

    await expect(reconcileRuntimeSetupFromEvidence({ featureId: FEATURE_ID, runDir })).resolves.toBeNull()
  })
})
