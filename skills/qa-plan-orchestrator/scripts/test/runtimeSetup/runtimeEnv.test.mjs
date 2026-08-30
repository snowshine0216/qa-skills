// Characterization tests for runtimeEnv.mjs, written before its Batch 4 decomposition — this
// module previously had zero direct unit coverage (only reached indirectly through runPhase.mjs
// phase0). Pins buildRuntimeSetup's per-source-family checks (pass/blocked/manual-browser),
// the on-disk json+md artifacts it writes, and the supporting-source classification behavior,
// so the checkSourceFamily/blockedEntry/runCommand/buildRuntimeSetupMarkdown split stays
// behavior-identical.
import { describe, it, expect, beforeEach, afterEach } from 'vitest'
import { mkdtempSync, mkdirSync, writeFileSync, chmodSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { buildRuntimeSetup, resolveRequestedSources } from '../../lib/runtimeSetup/runtimeEnv.mjs'

let outputDir
let scriptDir
const previousEnv = {}

function withEnv(overrides) {
  for (const [key, value] of Object.entries(overrides)) {
    if (previousEnv[key] === undefined) previousEnv[key] = process.env[key]
    if (value === undefined) delete process.env[key]
    else process.env[key] = value
  }
}

function makeScript(name, body) {
  const path = join(scriptDir, name)
  writeFileSync(path, `#!/bin/bash\n${body}\n`, 'utf8')
  chmodSync(path, 0o755)
  return path
}

beforeEach(() => {
  outputDir = mkdtempSync(join(tmpdir(), 'runtimeEnv-out-'))
  scriptDir = mkdtempSync(join(tmpdir(), 'runtimeEnv-scripts-'))
})

afterEach(() => {
  rmSync(outputDir, { recursive: true, force: true })
  rmSync(scriptDir, { recursive: true, force: true })
  for (const [key, value] of Object.entries(previousEnv)) {
    if (value === undefined) delete process.env[key]
    else process.env[key] = value
  }
  for (const key of Object.keys(previousEnv)) delete previousEnv[key]
})

// Task 2 (GitHub default-on): resolveRequestedSources is the seam that makes GitHub a
// first-class default source alongside Jira, rather than an opt-in family a caller had
// to explicitly name. It wraps normalizeRequestedSourceFamilies so string/array inputs
// still normalize the same way, then guarantees 'github' is present exactly once.
describe('resolveRequestedSources — GitHub is a default source, not opt-in', () => {
  it('adds github alongside an explicitly requested jira', () => {
    expect(resolveRequestedSources({ requested: 'jira' })).toEqual(['jira', 'github'])
  })

  it('falls back to the jira+github baseline when nothing is requested', () => {
    expect(resolveRequestedSources({})).toEqual(['jira', 'github'])
    expect(resolveRequestedSources({ requested: '' })).toEqual(['jira', 'github'])
  })

  it('does not duplicate github when it is already present in the request', () => {
    expect(resolveRequestedSources({ requested: 'jira,github' })).toEqual(['jira', 'github'])
  })

  it('normalizes an array input the same way normalizeRequestedSourceFamilies does', () => {
    expect(resolveRequestedSources({ requested: ['confluence'] })).toEqual(['confluence', 'github'])
  })
})

describe('buildRuntimeSetup — figma (resolveCommand returns null)', () => {
  it('records a passing manual-browser-exploration entry without invoking any command', async () => {
    const result = await buildRuntimeSetup('BCIN-1001', ['figma'], outputDir)
    expect(result.ok).toBe(true)
    expect(result.setup_entries).toEqual([{
      source_family: 'figma',
      approved_skill: 'browser',
      availability_validation: 'manual browser exploration',
      auth_validation: 'manual browser exploration',
      status: 'pass',
      route_approved: true,
      blockers: '—',
      reference_classifications: ['primary'],
    }])
  })
})

describe('buildRuntimeSetup — unknown source family', () => {
  it('blocks with "unknown source family" and fails overall', async () => {
    const result = await buildRuntimeSetup('BCIN-1002', ['not-a-real-source'], outputDir)
    expect(result.ok).toBe(false)
    expect(result.setup_entries[0]).toMatchObject({
      source_family: 'not-a-real-source',
      status: 'blocked',
      route_approved: false,
      blockers: 'unknown source family',
    })
    expect(result.failures.length).toBeGreaterThan(0)
  })
})

describe('buildRuntimeSetup — jira via JIRA_CLI_SCRIPT override', () => {
  it('records a passing entry when the configured script exits 0', async () => {
    const script = makeScript('jira-ok.sh', 'exit 0')
    withEnv({ JIRA_CLI_SCRIPT: script })
    const result = await buildRuntimeSetup('BCIN-1003', ['jira'], outputDir)
    expect(result.ok).toBe(true)
    expect(result.setup_entries[0]).toMatchObject({
      source_family: 'jira',
      approved_skill: 'jira-cli',
      status: 'pass',
      route_approved: true,
      availability_validation: `${script} me`,
      auth_validation: `${script} returned success`,
    })
  })

  it('records a blocked entry with the trimmed stderr when the configured script exits non-zero', async () => {
    const script = makeScript('jira-fail.sh', 'echo "not logged in" 1>&2\nexit 1')
    withEnv({ JIRA_CLI_SCRIPT: script })
    const result = await buildRuntimeSetup('BCIN-1004', ['jira'], outputDir)
    expect(result.ok).toBe(false)
    expect(result.setup_entries[0]).toMatchObject({
      source_family: 'jira',
      status: 'blocked',
      route_approved: false,
      blockers: 'not logged in',
    })
  })
})

describe('buildRuntimeSetup — supporting-source classification', () => {
  it('classifies a source listed in FQPO_SUPPORTING_SOURCES as both primary and supporting', async () => {
    const script = makeScript('confluence-ok.sh', 'exit 0')
    withEnv({ CONFLUENCE_BIN: script, FQPO_SUPPORTING_SOURCES: 'confluence' })
    const result = await buildRuntimeSetup('BCIN-1005', ['confluence'], outputDir)
    expect(result.setup_entries[0].reference_classifications).toEqual(['primary', 'supporting'])
    expect(result.has_supporting_artifacts).toBe(true)
  })
})

describe('buildRuntimeSetup — confluence seed page probe', () => {
  it('runs confluence read of the seed page id when seedConfluenceUrl is provided', async () => {
    const script = makeScript('confluence-ok.sh', 'exit 0')
    withEnv({ CONFLUENCE_BIN: script })
    const result = await buildRuntimeSetup('BCIN-1007', ['confluence'], outputDir, {
      seedConfluenceUrl: 'https://example.atlassian.net/wiki/spaces/BEC/pages/6580633818',
    })
    expect(result.setup_entries[0].availability_validation).toBe(`${script} read 6580633818`)
    expect(result.setup_entries[0].availability_validation).not.toMatch(/\bspaces\b/)
    expect(result.setup_entries[0].status).toBe('pass')
  })

  it('keeps the spaces probe when no seed page id can be extracted', async () => {
    const script = makeScript('confluence-ok.sh', 'exit 0')
    withEnv({ CONFLUENCE_BIN: script })
    const result = await buildRuntimeSetup('BCIN-1008', ['confluence'], outputDir)
    expect(result.setup_entries[0].availability_validation).toBe(`${script} spaces`)
  })
})

describe('buildRuntimeSetup — on-disk artifacts', () => {
  it('writes runtime_setup_<featureId>.json and .md with the same setup_entries', async () => {
    const result = await buildRuntimeSetup('BCIN-1006', ['figma'], outputDir, {
      supportingIssuePolicy: 'context_only_no_defect_analysis',
      deepResearchPolicy: 'tavily_first_confluence_second',
      supportingIssueKeys: ['BCIN-999'],
    })

    const jsonPath = join(outputDir, 'runtime_setup_BCIN-1006.json')
    const mdPath = join(outputDir, 'runtime_setup_BCIN-1006.md')
    const savedJson = JSON.parse(readFileSync(jsonPath, 'utf8'))
    expect(savedJson).toEqual(result)

    const md = readFileSync(mdPath, 'utf8')
    expect(md).toContain('# Runtime Setup — BCIN-1006')
    expect(md).toContain('| figma | browser | manual browser exploration')
    expect(md).toContain('context_only_no_defect_analysis')
    expect(md).toContain('tavily_first_confluence_second')
    expect(md).toContain('BCIN-999')
  })
})
