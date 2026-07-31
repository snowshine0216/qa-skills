// skills/qa-artifact-map/scripts/test/groundTruth/qpoArtifactLookup.test.mjs
import { describe, it, expect, beforeEach, afterEach } from 'vitest'
import { mkdtempSync, mkdirSync, writeFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { parseQpoArtifactLookup, readQpoArtifactLookup } from '../../lib/groundTruth/qpoArtifactLookup.mjs'

// A trimmed but real-shaped fixture mirroring
// context/artifact_lookup_BCIN-8194.md's actual table (15-column "extended"
// lookup shape written by qa-plan-orchestrator's own artifactLookup.mjs).
const FIXTURE_MD = `# Artifact Lookup — BCIN-8194

| # | Artifact Key | File Path | Artifact Kind | Source Family | Policy Tag | Source Phase | Phase Required By | Requirement IDs | Satisfies User Request | Phase 4a | Phase 4b | Phase 5a | Phase 5b | Phase 6 |
|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|
| 1 | \`jira_context\` | \`context/jira_issue_BCIN-8194.md\` | jira_issue | jira | primary | Phase 1 | phase1 | \`req-1\` | yes | ❌ | ❌ | ✓ | ✓ | ❌ |
| 2 | \`checkpoint_audit\` | \`context/checkpoint_audit_BCIN-8194.md\` | checkpoint_audit | workflow | checkpoint | Phase 5b | — | \`—\` | no | ❌ | ❌ | ❌ | ✓ | ❌ |
| 3 | \`wiki_knowledge\` | \`context/wiki_knowledge_BCIN-8194.md\` | wiki_knowledge | workflow | context | Phase 1 | — | \`—\` | no | ❌ | ✓ | ✓ | ✓ | ❌ |
`

describe('parseQpoArtifactLookup (pure)', () => {
  it('parses each row into relPath -> {stageId, note} using the raw self-reported Source Phase', () => {
    const map = parseQpoArtifactLookup(FIXTURE_MD)
    expect(map.size).toBe(3)
    expect(map.get('context/jira_issue_BCIN-8194.md')).toEqual({
      stageId: 'phase1',
      note: 'artifact_lookup self-report: "Phase 1"',
    })
    expect(map.get('context/checkpoint_audit_BCIN-8194.md').stageId).toBe('phase5b')
  })

  it('converts a dotted phase like "Phase 0.5" to stageId "phase0_5"', () => {
    const md = `| 1 | \`x\` | \`context/x.md\` | x | workflow | context | Phase 0.5 | — | \`—\` | no | ❌ | ❌ | ❌ | ❌ | ❌ |`
    const map = parseQpoArtifactLookup(md)
    expect(map.get('context/x.md').stageId).toBe('phase0_5')
  })

  it('does NOT correct the wiki_knowledge / phase5a mismatches — this reader is the raw self-report, not the corrected classification', () => {
    // The real run's rules-based classification (targets/qa-plan-orchestrator.mjs)
    // corrects this to phase0, but the artifact_lookup file itself self-reports
    // Phase 1 — this reader must surface exactly that raw self-report.
    const map = parseQpoArtifactLookup(FIXTURE_MD)
    expect(map.get('context/wiki_knowledge_BCIN-8194.md').stageId).toBe('phase1')
  })

  it('returns an empty Map for content with no matching rows', () => {
    expect(parseQpoArtifactLookup('# Empty\n\nNo table here.\n').size).toBe(0)
  })

  it('returns an empty Map for empty/undefined content without throwing', () => {
    expect(parseQpoArtifactLookup('').size).toBe(0)
    expect(() => parseQpoArtifactLookup(undefined)).not.toThrow()
  })
})

describe('readQpoArtifactLookup (I/O boundary)', () => {
  let dir
  beforeEach(() => { dir = mkdtempSync(join(tmpdir(), 'qpo-artifact-lookup-')) })
  afterEach(() => { rmSync(dir, { recursive: true, force: true }) })

  it('reads a real file off disk and parses it identically to the pure function', async () => {
    const contextDir = join(dir, 'context')
    mkdirSync(contextDir, { recursive: true })
    const lookupPath = join(contextDir, 'artifact_lookup_BCIN-8194.md')
    writeFileSync(lookupPath, FIXTURE_MD)
    const map = await readQpoArtifactLookup(lookupPath)
    expect(map).toEqual(parseQpoArtifactLookup(FIXTURE_MD))
  })

  it('returns an empty Map (never throws) when the lookup file does not exist yet', async () => {
    const map = await readQpoArtifactLookup(join(dir, 'context', 'artifact_lookup_BCIN-9999.md'))
    expect(map.size).toBe(0)
  })
})
