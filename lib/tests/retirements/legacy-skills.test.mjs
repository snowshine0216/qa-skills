import { spawnSync } from 'node:child_process'
import { lstatSync, mkdtempSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { expect, it } from 'vitest'

const root = resolve(import.meta.dirname, '../../..')
const retiredSkills = Object.freeze(['explain-defect', 'mdx-report-benchmark', 'tavily-search'])
const retainedSkills = Object.freeze(['agent-browser', 'defects-analysis', 'single-defects-analysis'])
const entryExists = (path) => lstatSync(path, { throwIfNoEntry: false }) !== undefined

function listedSkillNames(stdout) {
  return stdout.split('\n')
    .map((line) => line.match(/^\s{2}([^\s]+)/)?.[1])
    .filter(Boolean)
}

it('omits retired skills from real CLI discovery while retaining approved skills', () => {
  const home = mkdtempSync(join(tmpdir(), 'legacy-skill-retirement-'))
  try {
    const listed = spawnSync('bash', ['bin/qa-skills', 'list'], {
      cwd: root,
      encoding: 'utf8',
      timeout: 10_000,
      env: {
        ...process.env,
        CI: 'true',
        HOME: home,
        QA_SKILLS_HOME: join(home, '.qa-skills'),
      },
    })

    expect(listed.error).toBeUndefined()
    expect(listed.status).toBe(0)
    const names = listedSkillNames(listed.stdout)
    for (const skill of retiredSkills) expect(names).not.toContain(skill)
    for (const skill of retainedSkills) expect(names).toContain(skill)
  } finally {
    rmSync(home, { recursive: true, force: true })
  }
}, 15_000)

it('removes retired skill roots and legacy discovery links', () => {
  for (const skill of retiredSkills) {
    expect(entryExists(join(root, 'skills', skill)), skill).toBe(false)
  }

  for (const link of [
    '.agents/skills/tavily-search',
    '.claude/skills/tavily-search',
    '.claude/skills/explain-defect',
  ]) {
    expect(entryExists(join(root, link)), link).toBe(false)
  }
})

it('removes only the retired explain-defect writer role and migration entry', () => {
  for (const role of [
    '.claude/agents/explain-defect-writer.agent.md',
    '.github/agents/explain-defect-writer.agent.md',
    '.codex/agents/explain-defect-writer.toml',
  ]) {
    expect(entryExists(join(root, role)), role).toBe(false)
  }

  const migration = JSON.parse(readFileSync(
    join(root, '.codex/claude-agent-migration.json'),
    'utf8',
  ))
  expect(migration.generated_profiles).not.toContain('explain-defect-writer.toml')
})
