// lib/strategy-test/tests/consolidator.test.mjs
import { describe, it, expect, beforeEach, afterEach } from 'vitest'
import { mkdtemp, rm, writeFile, mkdir, readFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { readFindings, groupAndSort, planConsolidation } from '../consolidator.mjs'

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

  it('records gate failures with correct reason', async () => {
    const bad = goodFinding({ type: 'stale' })
    await writeFile(join(runDir, 'findings.jsonl'), `${JSON.stringify(bad)}\n`, 'utf8')
    const plan = await planConsolidation({ runDir, repoRoot, runId: 'r-1' })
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
