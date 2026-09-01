// Linked-skill invocation contract.
//
// Campaign skills in `.agents/skills` ∪ `.claude/skills` are human-slash-only
// (`disable-model-invocation: true`). Library skills stay model-callable and
// must not gain that flag. Deleted skills must not reappear as links.
// CLAUDE.md is the instruction-layer half of this contract: it must not
// auto-dispatch campaign skills. android-jobs-analyze must not name deleted
// skills as setup prerequisites.

import { existsSync, readdirSync, readFileSync, lstatSync, readlinkSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { describe, expect, it } from 'vitest'

const REPO_ROOT = resolve(import.meta.dirname, '..', '..')
const REGISTRIES = [
  join(REPO_ROOT, '.agents', 'skills'),
  join(REPO_ROOT, '.claude', 'skills'),
]
const CODEX_REGISTRY = join(REPO_ROOT, '.agents', 'skills')

const LIBRARY_SKILLS = Object.freeze([
  'agent-browser',
  'confluence',
  'github',
  'jenkins',
  'jira-cli',
  'playwright-cli',
  'qa-skills-upgrade',
  'strategy-knowledge',
  'strategy-object-inventory',
  'strategy-test',
  'tavily-search',
])

const DELETED_SKILLS = Object.freeze([
  'agent-idempotency',
  'analyze-job-report',
  'ci-batch-report',
  'daily-update',
  'fix-batch',
  'fix-script-failure',
  'pptx',
])

const CAMPAIGN_AUTO_DISPATCH_SKILLS = Object.freeze([
  'qa-plan-orchestrator',
  'qa-browser-test',
  'defects-analysis',
  'rca',
  'eks-env',
  'fix-tracker',
])

const LIBRARY_ROUTING_PHRASES = Object.freeze([
  'invoke jira-cli',
  'invoke confluence',
  'invoke github',
  'invoke ship',
])

const ANDROID_JENKINS_ENV_VARS = Object.freeze([
  'JENKINS_ANDROID_CI_URL',
  'JENKINS_ANDROID_CI_USER',
  'JENKINS_ANDROID_CI_TOKEN',
])

function frontmatterBlock(markdown) {
  const m = markdown.match(/^---\n([\s\S]*?)\n---\n/)
  if (!m) throw new Error('SKILL.md has no YAML frontmatter block')
  return m[1]
}

function topLevelKeys(block) {
  return block.split('\n')
    .map((line) => line.match(/^([A-Za-z_][A-Za-z0-9_-]*):/))
    .filter(Boolean)
    .map((m) => m[1])
}

function scalarValue(block, key) {
  const m = block.match(new RegExp(`^${key}:[ \\t]*(.+)$`, 'm'))
  return m ? m[1].trim() : null
}

function listLinkedNames(dir) {
  return readdirSync(dir).filter((name) => !name.startsWith('.'))
}

function nestedScalarValue(yaml, parent, key) {
  const m = yaml.match(new RegExp(`^${parent}:\\s*\\n^[ \\t]+${key}:[ \\t]*(.+)$`, 'm'))
  return m ? m[1].trim() : null
}

function linkedUnion() {
  const names = new Set()
  for (const dir of REGISTRIES) {
    for (const name of listLinkedNames(dir)) names.add(name)
  }
  return [...names].sort()
}

function readRepoFile(relativePath) {
  return readFileSync(join(REPO_ROOT, relativePath), 'utf8')
}

function markdownSection(markdown, heading) {
  const marker = `## ${heading}`
  const start = markdown.indexOf(marker)
  if (start < 0) throw new Error(`missing ${marker}`)
  const after = markdown.slice(start + marker.length)
  const next = after.search(/\n## /)
  return next < 0 ? after : after.slice(0, next)
}

describe('linked skill human invocation', () => {
  const linked = linkedUnion()

  it('does not rediscover deleted skills', () => {
    for (const name of DELETED_SKILLS) {
      expect(linked, `${name} must not remain in a discovery registry`).not.toContain(name)
    }
  })

  it('keeps every registry entry a relative link into this repo skills/', () => {
    for (const dir of REGISTRIES) {
      for (const name of listLinkedNames(dir)) {
        const link = join(dir, name)
        expect(lstatSync(link).isSymbolicLink(), `${link} must be a symlink`).toBe(true)
        const target = readlinkSync(link)
        expect(target, `${link} must be a relative ../../skills/${name} link`).toBe(
          `../../skills/${name}`,
        )
      }
    }
  })

  it.each(linked)('%s frontmatter matches the library/campaign invocation rule', (name) => {
    const skillMd = readFileSync(join(REPO_ROOT, 'skills', name, 'SKILL.md'), 'utf8')
    const block = frontmatterBlock(skillMd)
    const keys = topLevelKeys(block)
    const flag = scalarValue(block, 'disable-model-invocation')
    const userInvocable = scalarValue(block, 'user-invocable')

    expect(keys).toContain('name')
    expect(keys).toContain('description')

    if (LIBRARY_SKILLS.includes(name)) {
      expect(keys, `${name} is library and must not set disable-model-invocation`).not.toContain(
        'disable-model-invocation',
      )
      return
    }

    expect(flag, `${name} is campaign and must set disable-model-invocation: true`).toBe('true')
    if (userInvocable !== null) {
      expect(userInvocable, `${name} must stay slash-invocable`).toBe('true')
    }
  })

  it.each(listLinkedNames(CODEX_REGISTRY).filter((name) => !LIBRARY_SKILLS.includes(name)))(
    '%s is explicit-only in Codex',
    (name) => {
      const policyPath = join(REPO_ROOT, 'skills', name, 'agents', 'openai.yaml')
      expect(existsSync(policyPath), `${name} requires agents/openai.yaml`).toBe(true)
      const policy = readFileSync(policyPath, 'utf8')
      expect(
        nestedScalarValue(policy, 'policy', 'allow_implicit_invocation'),
        `${name} must disable implicit invocation`,
      ).toBe('false')
    },
  )

  it('CLAUDE.md does not auto-dispatch campaign skills', () => {
    const claudeMd = readRepoFile('CLAUDE.md')
    expect(claudeMd).not.toMatch(/ALWAYS invoke/i)
    const skillRouting = markdownSection(claudeMd, 'Skill routing')
    for (const name of CAMPAIGN_AUTO_DISPATCH_SKILLS) {
      expect(skillRouting, `Skill routing must not auto-dispatch ${name}`).not.toContain(name)
    }
    for (const phrase of LIBRARY_ROUTING_PHRASES) {
      expect(skillRouting, `Skill routing must keep ${phrase}`).toContain(phrase)
    }
  })

  it('android-jobs-analyze SKILL.md does not mention deleted ci-batch-report', () => {
    const skillMd = readRepoFile(join('skills', 'android-jobs-analyze', 'SKILL.md'))
    expect(skillMd).not.toContain('ci-batch-report')
    expect(skillMd).toContain('`jenkins`')
    for (const name of ANDROID_JENKINS_ENV_VARS) {
      expect(skillMd, `operators must still be pointed at ${name}`).toContain(name)
    }
  })
})
