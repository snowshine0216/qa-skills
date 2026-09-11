// lib/strategy-test/tests/consolidator.test.mjs
import { describe, it, expect, beforeEach, afterEach } from 'vitest'
import { mkdtemp, rm, writeFile, mkdir, readFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { readFindings, groupAndSort, planConsolidation } from '../consolidator.mjs'
import { applyParentLink } from '../consolidatorPlanning.mjs'

const goodFinding = (overrides = {}) => ({
  captured_at: '2026-04-23T10:00:00Z',
  type: 'workflow',
  surface: 'bi-web',
  proposed_destination: 'domain-skills/bi-web/prompt-editor.md',
  evidence: 'run',
  finding: 'The prompt editor requires clicking Allow element import.',
  snippet: 'playwright-cli click(x,y)',
  why: 'UI label is misleading',
  ...overrides,
})

describe('readFindings', () => {
  let runDir
  beforeEach(async () => { runDir = await mkdtemp(join(tmpdir(), 'st-cons-')) })
  afterEach(async () => { await rm(runDir, { recursive: true, force: true }) })

  it('returns [] when findings.jsonl is missing', async () => {
    expect(await readFindings(runDir)).toEqual([])
  })

  it('skips malformed lines and returns valid ones', async () => {
    await writeFile(join(runDir, 'findings.jsonl'),
      `${JSON.stringify(goodFinding())}\nnot json\n${JSON.stringify(goodFinding({ captured_at: '2026-04-23T11:00:00Z' }))}\n`,
      'utf8')
    expect((await readFindings(runDir)).length).toBe(2)
  })
})

describe('groupAndSort', () => {
  it('groups by destination and sorts ascending by captured_at', () => {
    const f1 = goodFinding({ captured_at: '2026-04-23T12:00:00Z' })
    const f2 = goodFinding({ captured_at: '2026-04-23T10:00:00Z' })
    const f3 = goodFinding({ proposed_destination: 'domain-skills/bi-web/other.md' })
    const grouped = groupAndSort([f1, f2, f3])
    expect(Object.keys(grouped)).toEqual(['domain-skills/bi-web/other.md', 'domain-skills/bi-web/prompt-editor.md'])
    expect(grouped['domain-skills/bi-web/prompt-editor.md'][0]).toBe(f2)
  })
})

describe('applyParentLink', () => {
  it('returns updated collections without mutating caller-owned accumulators', () => {
    const writes = Object.freeze([{ path: 'existing.md', content: 'existing', action: 'updated' }])
    const promoted = Object.freeze([{ destination: 'existing.md', action: 'updated' }])

    const result = applyParentLink(writes, promoted, {
      parentPath: 'parent/README.md', updatedParent: 'Related: ./child.md',
    })

    expect(result).toEqual({
      writes: [
        ...writes,
        { path: 'parent/README.md', content: 'Related: ./child.md', action: 'updated' },
      ],
      promoted: [
        ...promoted,
        { destination: 'parent/README.md', action: 'updated' },
      ],
    })
    expect(writes).toHaveLength(1)
    expect(promoted).toHaveLength(1)
  })
})

describe('planConsolidation (happy path)', () => {
  let runDir, repoRoot
  beforeEach(async () => {
    runDir = await mkdtemp(join(tmpdir(), 'st-cons-run-'))
    repoRoot = await mkdtemp(join(tmpdir(), 'st-cons-repo-'))
    // Skeleton SKILL.md
    await mkdir(join(repoRoot, 'skills/strategy-test/domain-skills/bi-web'), { recursive: true })
    await writeFile(join(repoRoot, 'skills/strategy-test/SKILL.md'), `# strategy-test\n\n## Topic map\n\n### By workflow\n\n### By surface\n\n- \`domain-skills/bi-web/README.md\` — BI Web\n\n### By UI mechanic\n\n### Benchmarks\n`, 'utf8')
    await writeFile(join(repoRoot, 'skills/strategy-test/domain-skills/bi-web/README.md'), 'Purpose: BI Web\nRelated:\n\n', 'utf8')
  })
  afterEach(async () => {
    await rm(runDir, { recursive: true, force: true })
    await rm(repoRoot, { recursive: true, force: true })
  })

  it('plans creation of a new topic file and SKILL.md topic-map update', async () => {
    await writeFile(join(runDir, 'findings.jsonl'), `${JSON.stringify(goodFinding())}\n`, 'utf8')
    const plan = await planConsolidation({ runDir, repoRoot, runId: 'r-1' })
    const paths = plan.writes.map((w) => w.path)
    expect(paths).toContain('skills/strategy-test/domain-skills/bi-web/prompt-editor.md')
    expect(paths).toContain('skills/strategy-test/SKILL.md')
    const newFile = plan.writes.find((w) => w.path.endsWith('prompt-editor.md'))
    expect(newFile.action).toBe('created')
    expect(newFile.content).toContain('**Purpose:** Durable notes for prompt editor on bi-web.')
    expect(plan.consolidationReport.promoted).toEqual(expect.arrayContaining([
      expect.objectContaining({ destination: 'skills/strategy-test/domain-skills/bi-web/prompt-editor.md', action: 'created' }),
    ]))
  })

  it('collapses within-run duplicates into a single skipped record', async () => {
    const dup = goodFinding({ captured_at: '2026-04-23T11:00:00Z' })
    await writeFile(join(runDir, 'findings.jsonl'),
      `${JSON.stringify(goodFinding())}\n${JSON.stringify(dup)}\n`, 'utf8')
    const plan = await planConsolidation({ runDir, repoRoot, runId: 'r-1' })
    const skipped = plan.consolidationReport.skipped.filter((s) => s.reason === 'collapsed_duplicate')
    expect(skipped).toHaveLength(1)
  })

  // Was `type: 'stale'`. Since task 5, `stale` is a CONTROL type resolved before the
  // durable gate ever runs, so it no longer exercises the gate. `note` keeps the test's
  // actual intent — a type outside DURABLE_TYPES is reported as not_durable — intact.
  it('records gate failures with correct reason', async () => {
    const bad = goodFinding({ type: 'note' })
    await writeFile(join(runDir, 'findings.jsonl'), `${JSON.stringify(bad)}\n`, 'utf8')
    const plan = await planConsolidation({ runDir, repoRoot, runId: 'r-1' })
    expect(plan.consolidationReport.skipped[0].reason).toBe('not_durable')
    expect(plan.writes.length).toBe(0)
  })

  // Regression: a durable claim whose EVIDENCE cites the run was silently discarded.
  // Executors are instructed to cite evidence, and evidence names the run — so on the
  // BCIN-8337 run this dropped 139/147 findings, 123 of them durable claims. The run_id
  // is scrubbed before the gate, so the rule ("a promoted doc carries no one-off
  // identifier") is satisfied rather than weakened.
  it('promotes a durable finding whose evidence cites the run_id, and writes no run_id', async () => {
    const f = goodFinding({ evidence: 'reproduced twice on run-12345678' })
    await writeFile(join(runDir, 'findings.jsonl'), `${JSON.stringify(f)}\n`, 'utf8')
    const plan = await planConsolidation({ runDir, repoRoot, runId: 'run-12345678' })

    expect(plan.consolidationReport.skipped.filter((s) => s.reason === 'not_durable')).toHaveLength(0)
    const written = plan.writes.find((w) => w.path.endsWith('prompt-editor.md'))
    expect(written).toBeDefined()
    // The durable rule the spec actually protects: no one-off identifier in the doc.
    expect(written.content).not.toMatch(/run-12345678/)
    // ...while the knowledge itself survives.
    expect(written.content).toContain('Allow element import')
  })

  it('still drops a run-scoped CLAIM as not_durable after scrubbing (no laundering)', async () => {
    // Scrubbing removes the identifier; it must not turn a non-durable finding durable.
    // A secret is still a secret once the run_id is gone.
    const f = goodFinding({ evidence: 'Bearer abc.def seen on run-12345678' })
    await writeFile(join(runDir, 'findings.jsonl'), `${JSON.stringify(f)}\n`, 'utf8')
    const plan = await planConsolidation({ runDir, repoRoot, runId: 'run-12345678' })
    expect(plan.consolidationReport.skipped[0].reason).toBe('not_durable')
    expect(plan.writes.length).toBe(0)
  })
})

describe('planConsolidation — large topics stay in `<topic>.md` (no auto-folder-promotion)', () => {
  let runDir, repoRoot
  beforeEach(async () => {
    runDir = await mkdtemp(join(tmpdir(), 'st-cons-grow-'))
    repoRoot = await mkdtemp(join(tmpdir(), 'st-cons-repo-grow-'))
    await mkdir(join(repoRoot, 'skills/strategy-test/domain-skills/bi-web'), { recursive: true })
    await writeFile(join(repoRoot, 'skills/strategy-test/SKILL.md'),
      `# strategy-test\n\n## Topic map\n\n### By workflow\n\n### By surface\n\n### By UI mechanic\n\n- \`domain-skills/bi-web/prompt-editor.md\` — prompt editor\n\n### Benchmarks\n`, 'utf8')
    // Seed existing topic with 250+ lines — well past the previous 200-line threshold.
    const seeded = `**Purpose:** notes\n**Related:**\n\n${'filler\n'.repeat(250)}`
    await writeFile(join(repoRoot, 'skills/strategy-test/domain-skills/bi-web/prompt-editor.md'), seeded, 'utf8')
  })
  afterEach(async () => {
    await rm(runDir, { recursive: true, force: true })
    await rm(repoRoot, { recursive: true, force: true })
  })

  it('appends to the existing .md and never creates a nested README.md folder', async () => {
    const finding = {
      captured_at: '2026-04-23T10:00:00Z',
      type: 'workflow',
      surface: 'bi-web',
      proposed_destination: 'domain-skills/bi-web/prompt-editor.md',
      evidence: 'run',
      finding: 'new durable finding added on top of a large file',
      snippet: 'some snippet',
      why: 'UI label is misleading',
    }
    await writeFile(join(runDir, 'findings.jsonl'), `${JSON.stringify(finding)}\n`, 'utf8')
    const plan = await planConsolidation({ runDir, repoRoot, runId: 'r' })

    const paths = plan.writes.map((w) => w.path)
    expect(paths).toContain('skills/strategy-test/domain-skills/bi-web/prompt-editor.md')
    expect(paths.some((p) => p.endsWith('/prompt-editor/README.md'))).toBe(false)
    expect(plan.deletions).toEqual([])

    const updated = plan.writes.find((w) => w.path.endsWith('prompt-editor.md'))
    expect(updated.action).toBe('updated')
    expect(updated.content).toContain('new durable finding added on top of a large file')

    expect(plan.consolidationReport.promoted).toEqual(expect.arrayContaining([
      expect.objectContaining({
        destination: 'skills/strategy-test/domain-skills/bi-web/prompt-editor.md',
        action: 'updated',
      }),
    ]))
    expect(plan.consolidationReport.promoted.some((p) => p.action === 'folder_promoted')).toBe(false)
  })
})

describe('planConsolidation — promotedFindings tracking', () => {
  let runDir, repoRoot
  beforeEach(async () => {
    runDir = await mkdtemp(join(tmpdir(), 'st-cons-pf-'))
    repoRoot = await mkdtemp(join(tmpdir(), 'st-cons-repo-pf-'))
    await mkdir(join(repoRoot, 'skills/strategy-test/domain-skills/bi-web'), { recursive: true })
    await writeFile(join(repoRoot, 'skills/strategy-test/SKILL.md'), `# strategy-test\n\n## Topic map\n\n### By workflow\n\n### By surface\n\n- \`domain-skills/bi-web/README.md\` — BI Web\n\n### By UI mechanic\n\n### Benchmarks\n`, 'utf8')
    await writeFile(join(repoRoot, 'skills/strategy-test/domain-skills/bi-web/README.md'), 'Purpose: BI Web\nRelated:\n\n', 'utf8')
  })
  afterEach(async () => {
    await rm(runDir, { recursive: true, force: true })
    await rm(repoRoot, { recursive: true, force: true })
  })

  it('returns promotedFindings array with finding_id of actually-promoted findings', async () => {
    const f = goodFinding({ finding_id: 'u:1:0' })
    await writeFile(join(runDir, 'findings.jsonl'), `${JSON.stringify(f)}\n`, 'utf8')
    const plan = await planConsolidation({ runDir, repoRoot, runId: 'r-pf' })
    expect(Array.isArray(plan.promotedFindings)).toBe(true)
    expect(plan.promotedFindings).toContain('u:1:0')
  })

  it('excludes deduplicated (dropped) findings from promotedFindings', async () => {
    const original = goodFinding({ captured_at: '2026-04-23T10:00:00Z', finding_id: 'u:1:0' })
    const duplicate = goodFinding({ captured_at: '2026-04-23T11:00:00Z', finding_id: 'u:1:1' })
    await writeFile(join(runDir, 'findings.jsonl'), `${JSON.stringify(original)}\n${JSON.stringify(duplicate)}\n`, 'utf8')
    const plan = await planConsolidation({ runDir, repoRoot, runId: 'r-pf-dup' })
    expect(plan.promotedFindings).toContain('u:1:0')
    expect(plan.promotedFindings).not.toContain('u:1:1')
  })

  it('excludes gate-failed findings from promotedFindings', async () => {
    const bad = goodFinding({ type: 'stale', finding_id: 'u:1:0' })
    await writeFile(join(runDir, 'findings.jsonl'), `${JSON.stringify(bad)}\n`, 'utf8')
    const plan = await planConsolidation({ runDir, repoRoot, runId: 'r-pf-gate' })
    expect(plan.promotedFindings).toHaveLength(0)
  })

  // `note` rather than `stale` for the same reason as above: stale is now resolved
  // before grouping, so it would report `invalid_stale_correction`, not a gate reason.
  it('returns skippedFindings with finding_id and reason for gate-failed findings', async () => {
    const bad = goodFinding({ type: 'note', finding_id: 'u:1:0' })
    await writeFile(join(runDir, 'findings.jsonl'), `${JSON.stringify(bad)}\n`, 'utf8')
    const plan = await planConsolidation({ runDir, repoRoot, runId: 'r-pf-skip' })
    const entry = plan.skippedFindings.find((s) => s.finding_id === 'u:1:0')
    expect(entry).toBeDefined()
    expect(entry.reason).toBe('not_durable')
  })

  it('returns skippedFindings entry for collapsed_duplicate with reason collapsed_duplicate', async () => {
    const original = goodFinding({ captured_at: '2026-04-23T10:00:00Z', finding_id: 'u:1:0' })
    const duplicate = goodFinding({ captured_at: '2026-04-23T11:00:00Z', finding_id: 'u:1:1' })
    await writeFile(join(runDir, 'findings.jsonl'), `${JSON.stringify(original)}\n${JSON.stringify(duplicate)}\n`, 'utf8')
    const plan = await planConsolidation({ runDir, repoRoot, runId: 'r-pf-dup-skip' })
    const entry = plan.skippedFindings.find((s) => s.finding_id === 'u:1:1')
    expect(entry).toBeDefined()
    expect(entry.reason).toBe('collapsed_duplicate')
  })

  it('does not change existing writes/deletions/consolidationReport shape', async () => {
    await writeFile(join(runDir, 'findings.jsonl'), `${JSON.stringify(goodFinding())}\n`, 'utf8')
    const plan = await planConsolidation({ runDir, repoRoot, runId: 'r-shape' })
    expect(Array.isArray(plan.writes)).toBe(true)
    expect(Array.isArray(plan.deletions)).toBe(true)
    expect(plan.consolidationReport).toBeDefined()
    expect(plan.consolidationReport.promoted).toBeDefined()
    expect(plan.consolidationReport.skipped).toBeDefined()
  })

  it('plans no remaining writes when every finding already has promoted_at and is on disk', async () => {
    const dest = 'domain-skills/bi-web/prompt-editor.md'
    const finding = goodFinding({
      finding_id: 'u:1:0',
      promoted_at: '2026-04-23T12:00:00Z',
      synced_at: '2026-04-23T12:00:00Z',
    })
    await writeFile(join(runDir, 'findings.jsonl'), `${JSON.stringify(finding)}\n`, 'utf8')
    await writeFile(
      join(repoRoot, 'skills/strategy-test', dest),
      `# Prompt editor\n\n${finding.finding} ${finding.snippet}\n`,
      'utf8',
    )

    const plan = await planConsolidation({ runDir, repoRoot, runId: 'r-remaining' })

    expect(plan.promotedFindings).toEqual([])
    expect(plan.writes).toEqual([])
    expect(plan.consolidationReport.promoted).toEqual([])
  })
})

describe('groupAndSort — captured_at sort invariant (must NOT change)', () => {
  it('orders within a destination by captured_at ascending, then fingerprint', () => {
    const dest = 'domain-skills/bi-web/x.md'
    const later = { proposed_destination: dest, captured_at: '2026-04-23T12:00:00Z', finding: 'b', finding_id: 'u:1:1' }
    const earlier = { proposed_destination: dest, captured_at: '2026-04-23T10:00:00Z', finding: 'a', finding_id: 'u:1:0' }
    const grouped = groupAndSort([later, earlier])
    expect(grouped[dest].map(f => f.captured_at)).toEqual(['2026-04-23T10:00:00Z', '2026-04-23T12:00:00Z'])
  })
})

describe('planConsolidation — Related: link updates', () => {
  let runDir, repoRoot
  beforeEach(async () => {
    runDir = await mkdtemp(join(tmpdir(), 'st-cons-rel-'))
    repoRoot = await mkdtemp(join(tmpdir(), 'st-cons-repo-rel-'))
    await mkdir(join(repoRoot, 'skills/strategy-test/domain-skills/bi-web'), { recursive: true })
    await writeFile(join(repoRoot, 'skills/strategy-test/SKILL.md'),
      `# strategy-test\n\n## Topic map\n\n### By workflow\n\n### By surface\n\n### By UI mechanic\n\n### Benchmarks\n`, 'utf8')
    await writeFile(join(repoRoot, 'skills/strategy-test/domain-skills/bi-web/README.md'),
      'Purpose: BI Web\nRelated:\n\nExisting content.\n', 'utf8')
  })
  afterEach(async () => {
    await rm(runDir, { recursive: true, force: true })
    await rm(repoRoot, { recursive: true, force: true })
  })

  it('accumulates sibling link updates without clobbering when two findings share a parent dir', async () => {
    const finding1 = {
      captured_at: '2026-04-23T10:00:00Z', type: 'workflow', surface: 'bi-web',
      proposed_destination: 'domain-skills/bi-web/prompt-editor.md',
      evidence: 'run', finding: 'First durable finding.', snippet: 'click(x,y)', why: 'label issue',
    }
    const finding2 = {
      captured_at: '2026-04-23T11:00:00Z', type: 'workflow', surface: 'bi-web',
      proposed_destination: 'domain-skills/bi-web/report-builder.md',
      evidence: 'run', finding: 'Second durable finding.', snippet: 'click(a,b)', why: 'different label issue',
    }
    await writeFile(join(runDir, 'findings.jsonl'),
      `${JSON.stringify(finding1)}\n${JSON.stringify(finding2)}\n`, 'utf8')

    const plan = await planConsolidation({ runDir, repoRoot, runId: 'r' })

    const parentWrites = plan.writes.filter((w) => w.path.endsWith('domain-skills/bi-web/README.md'))
    expect(parentWrites).toHaveLength(1)
    expect(parentWrites[0].content).toContain('./prompt-editor.md')
    expect(parentWrites[0].content).toContain('./report-builder.md')

    const parentPromoted = plan.consolidationReport.promoted.filter(
      (p) => p.destination.endsWith('domain-skills/bi-web/README.md'),
    )
    expect(parentPromoted).toHaveLength(1)
  })

  it('updates parent README Related: line and emits it as an updated write', async () => {
    const finding = {
      captured_at: '2026-04-23T10:00:00Z',
      type: 'workflow',
      surface: 'bi-web',
      proposed_destination: 'domain-skills/bi-web/prompt-editor.md',
      evidence: 'run',
      finding: 'The prompt editor requires clicking Allow element import.',
      snippet: 'playwright-cli click(x,y)',
      why: 'UI label is misleading',
    }
    await writeFile(join(runDir, 'findings.jsonl'), `${JSON.stringify(finding)}\n`, 'utf8')
    const plan = await planConsolidation({ runDir, repoRoot, runId: 'r' })
    const parentWrite = plan.writes.find((w) => w.path.endsWith('domain-skills/bi-web/README.md'))
    expect(parentWrite).toBeDefined()
    expect(parentWrite.content).toContain('Related: ./prompt-editor.md')
  })
})

// ---------------------------------------------------------------------------
// Stale corrections (task 5.3 / 5.4)
// ---------------------------------------------------------------------------

describe('planConsolidation — stale corrections', () => {
  let runDir, repoRoot
  beforeEach(async () => {
    runDir = await mkdtemp(join(tmpdir(), 'st-cons-stale-run-'))
    repoRoot = await mkdtemp(join(tmpdir(), 'st-cons-stale-repo-'))
    await mkdir(join(repoRoot, 'skills/strategy-test/domain-skills/bi-web'), { recursive: true })
    await writeFile(join(repoRoot, 'skills/strategy-test/SKILL.md'), `# strategy-test\n\n## Topic map\n\n### By workflow\n\n### By surface\n\n### By UI mechanic\n\n### Benchmarks\n`, 'utf8')
  })
  afterEach(async () => {
    await rm(runDir, { recursive: true, force: true })
    await rm(repoRoot, { recursive: true, force: true })
  })

  const staleCorrection = (overrides = {}) => goodFinding({
    type: 'stale',
    finding: 'The Allow element import claim is no longer true.',
    evidence: 'The tab now shows a direct file input.',
    ...overrides,
  })

  const write = async (findings) => {
    await writeFile(join(runDir, 'findings.jsonl'), findings.map((f) => `${JSON.stringify(f)}\n`).join(''), 'utf8')
  }

  // BCIN-shaped regression: a workflow claim, then a later contradiction of it.
  it('promotes NEITHER the superseded claim nor the correction', async () => {
    const earlier = goodFinding({ finding_id: 'u:1:0', captured_at: '2026-04-23T10:00:00Z' })
    const correction = staleCorrection({
      finding_id: 'u:1:1',
      captured_at: '2026-04-23T11:00:00Z',
      supersedes_finding_id: 'u:1:0',
    })
    await write([earlier, correction])

    const plan = await planConsolidation({ runDir, repoRoot, runId: 'r-stale' })

    expect(plan.writes).toEqual([])
    expect(plan.promotedFindings).toEqual([])
    expect(plan.staleReview.suppressedFindingIds).toEqual(expect.arrayContaining(['u:1:0', 'u:1:1']))
    expect(plan.staleReview.corrections).toHaveLength(1)
    expect(plan.staleReview.invalidCorrections).toEqual([])
  })

  it('still promotes an unrelated durable finding in the same run', async () => {
    const earlier = goodFinding({ finding_id: 'u:1:0', captured_at: '2026-04-23T10:00:00Z' })
    const unrelated = goodFinding({
      finding_id: 'u:2:0',
      captured_at: '2026-04-23T10:30:00Z',
      proposed_destination: 'domain-skills/bi-web/unrelated.md',
      finding: 'The export dialog keeps focus after Escape.',
      snippet: 'playwright-cli key Escape',
    })
    const correction = staleCorrection({
      finding_id: 'u:1:1',
      captured_at: '2026-04-23T11:00:00Z',
      supersedes_finding_id: 'u:1:0',
    })
    await write([earlier, unrelated, correction])

    const plan = await planConsolidation({ runDir, repoRoot, runId: 'r-stale-2' })

    expect(plan.promotedFindings).toEqual(['u:2:0'])
    const paths = plan.writes.map((w) => w.path)
    expect(paths).toContain('skills/strategy-test/domain-skills/bi-web/unrelated.md')
    expect(paths).not.toContain('skills/strategy-test/domain-skills/bi-web/prompt-editor.md')
  })

  // The anti-requirement: an unresolvable correction is review-only. It must NOT reach
  // for a similar-looking finding and suppress it.
  it('a correction with a missing relation suppresses nothing by text similarity', async () => {
    const lookalike = goodFinding({
      finding_id: 'u:1:0',
      finding: 'The Allow element import claim is no longer true.',
    })
    const correction = staleCorrection({
      finding_id: 'u:1:1',
      captured_at: '2026-04-23T11:00:00Z',
      supersedes_finding_id: 'u:9:9-does-not-exist',
    })
    await write([lookalike, correction])

    const plan = await planConsolidation({ runDir, repoRoot, runId: 'r-stale-3' })

    expect(plan.promotedFindings).toEqual(['u:1:0'])
    expect(plan.staleReview.suppressedFindingIds).toEqual(['u:1:1'])
    expect(plan.staleReview.invalidCorrections[0]).toMatchObject({
      finding_id: 'u:1:1',
      reason: 'missing_target',
    })
  })

  it('records suppression in skippedFindings with explicit reasons', async () => {
    const earlier = goodFinding({ finding_id: 'u:1:0', captured_at: '2026-04-23T10:00:00Z' })
    const correction = staleCorrection({
      finding_id: 'u:1:1',
      captured_at: '2026-04-23T11:00:00Z',
      supersedes_finding_id: 'u:1:0',
    })
    await write([earlier, correction])

    const plan = await planConsolidation({ runDir, repoRoot, runId: 'r-stale-4' })

    const byId = Object.fromEntries(plan.skippedFindings.map((s) => [s.finding_id, s.reason]))
    expect(byId['u:1:0']).toBe('superseded_by_stale')
    expect(byId['u:1:1']).toBe('stale_correction')
  })

  it('returns an empty staleReview for a run with no stale records (back-compat)', async () => {
    await write([goodFinding({ finding_id: 'u:1:0' })])

    const plan = await planConsolidation({ runDir, repoRoot, runId: 'r-nostale' })

    expect(plan.staleReview).toEqual({
      corrections: [],
      invalidCorrections: [],
      suppressedFindingIds: [],
    })
    expect(plan.promotedFindings).toEqual(['u:1:0'])
  })
})
