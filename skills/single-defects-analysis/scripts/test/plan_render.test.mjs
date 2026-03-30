import { it, expect } from 'vitest'
import { mkdtemp, mkdir, writeFile, readFile, rm } from 'node:fs/promises'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import { spawnSync } from 'node:child_process'

const SCRIPT = new URL('../lib/plan_render.sh', import.meta.url).pathname

const writeJson = async (path, value) => {
  await writeFile(path, JSON.stringify(value, null, 2))
}

it('renders FC steps and exploratory domains from PR impact artifacts', async () => {
  const runDir = await mkdtemp(join(tmpdir(), 'single-defects-plan-render-'))
  try {
    const contextDir = join(runDir, 'context')
    await mkdir(join(contextDir, 'prs'), { recursive: true })
    await writeJson(join(contextDir, 'issue_summary.json'), {
      summary: 'Fix login regression',
      status: 'In Progress',
      priority: 'High',
    })
    await writeJson(join(contextDir, 'fc_risk.json'), {
      risk_level: 'high',
      fc_steps_count: 2,
    })
    await writeFile(
      join(contextDir, 'prs', 'pr1_impact.md'),
      [
        '# PR 1',
        '## Key Testing Areas',
        '1. Validate login success path.',
        '2. Validate error handling on invalid credentials.',
        '## Affected Components',
        '- Auth API',
        '- Login UI',
      ].join('\n'),
    )

    const result = spawnSync('bash', [SCRIPT, 'BCIN-7795', runDir], { encoding: 'utf8' })
    expect(result.status).toBe(0)

    const output = result.stdout
    expect(output).toContain('# Testing Plan: BCIN-7795 - Fix login regression')
    expect(output).toContain('1. Validate login success path.')
    expect(output).toContain('2. Validate error handling on invalid credentials.')
    expect(output).toContain('## Exploratory Testing')
    expect(output).toContain('- Auth API')
    expect(output).toContain('- Login UI')
    expect(output).toContain('## PR Impact Summary')
  } finally {
    await rm(runDir, { recursive: true, force: true })
  }
})

it('falls back to generic FC steps when PR impact artifacts are absent', async () => {
  const runDir = await mkdtemp(join(tmpdir(), 'single-defects-plan-render-fallback-'))
  try {
    const contextDir = join(runDir, 'context')
    await mkdir(contextDir, { recursive: true })
    await writeJson(join(contextDir, 'issue_summary.json'), {
      summary: 'Fix search issue',
      status: 'Open',
      priority: 'Medium',
    })
    await writeJson(join(contextDir, 'fc_risk.json'), {
      risk_level: 'medium',
      fc_steps_count: 3,
    })

    const result = spawnSync('bash', [SCRIPT, 'BCIN-1001', runDir], { encoding: 'utf8' })
    expect(result.status).toBe(0)

    const output = result.stdout
    expect(output).toContain('1. Verify behavior path 1 for BCIN-1001.')
    expect(output).toContain('2. Verify behavior path 2 for BCIN-1001.')
    expect(output).toContain('3. Verify behavior path 3 for BCIN-1001.')
    expect(output).toContain('- No PR impact artifacts found.')
  } finally {
    await rm(runDir, { recursive: true, force: true })
  }
})

it('omits exploratory section for low risk', async () => {
  const runDir = await mkdtemp(join(tmpdir(), 'single-defects-plan-render-low-'))
  try {
    const contextDir = join(runDir, 'context')
    await mkdir(contextDir, { recursive: true })
    await writeJson(join(contextDir, 'issue_summary.json'), {
      summary: 'Minor text fix',
      status: 'Done',
      priority: 'Low',
    })
    await writeJson(join(contextDir, 'fc_risk.json'), {
      risk_level: 'low',
      fc_steps_count: 1,
    })

    const result = spawnSync('bash', [SCRIPT, 'BCIN-1002', runDir], { encoding: 'utf8' })
    expect(result.status).toBe(0)

    const output = result.stdout
    expect(output).not.toContain('## Exploratory Testing')
  } finally {
    await rm(runDir, { recursive: true, force: true })
  }
})
