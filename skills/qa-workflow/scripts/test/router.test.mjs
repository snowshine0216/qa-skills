import { existsSync, lstatSync, readFileSync, readdirSync, readlinkSync } from 'node:fs'
import { resolve, join } from 'node:path'
import { describe, expect, it } from 'vitest'

const REPO_ROOT = resolve(import.meta.dirname, '..', '..', '..', '..')
const ROUTER = 'qa-workflow'
const HANDOFFS = Object.freeze({
  plan: 'qa-test-plan',
  run: 'qa-test-run',
  explore: 'qa-test-explore',
  summary: 'qa-summary',
  'customer-issue': 'customer-defect-analysis',
  scorecard: 'harness-scorecard',
  'author-automation': 'qa-wdio-author',
})
const DIRECT_ONLY = Object.freeze(['automation-review', 'qa-wdio-fix-jobs'])

function read(relativePath) {
  return readFileSync(join(REPO_ROOT, relativePath), 'utf8')
}

function authoredSkills() {
  return readdirSync(join(REPO_ROOT, 'skills'))
    .filter((name) => existsSync(join(REPO_ROOT, 'skills', name, 'SKILL.md')))
    .filter((name) => name !== ROUTER)
}

describe('QA workflow router', () => {
  it('is one discoverable skill linked into both host registries', () => {
    const markdown = read(`skills/${ROUTER}/SKILL.md`)

    for (const registry of ['.agents/skills', '.claude/skills']) {
      const link = join(REPO_ROOT, registry, ROUTER)
      expect(lstatSync(link).isSymbolicLink()).toBe(true)
      expect(readlinkSync(link)).toBe(`../../skills/${ROUTER}`)
    }
    expect(markdown).toContain(`name: ${ROUTER}`)
    expect(markdown).not.toContain('disable-model-invocation:')
    expect(markdown).toContain('command: echo "doc-only skill')
    expect(markdown).toContain('[routing reference](references/routes.md)')
  })

  it('defines exactly seven opted-in handoffs', () => {
    const routes = read(`skills/${ROUTER}/references/routes.md`)

    for (const [verb, skill] of Object.entries(HANDOFFS)) {
      expect(routes).toContain(`| \`${verb}\``)
      expect(routes).toContain(`[${skill}](../../${skill}/SKILL.md)`)
    }
    const rows = routes.match(
      /\| `(?:plan|run|explore|summary|customer-issue|scorecard|author-automation)`/g,
    )
    expect(rows).toHaveLength(Object.keys(HANDOFFS).length)
  })

  it('keeps automation review and repair direct-only', () => {
    const routes = read(`skills/${ROUTER}/references/routes.md`)

    for (const skill of DIRECT_ONLY) {
      expect(routes).toContain(`[${skill}](../../${skill}/SKILL.md)`)
      expect(routes).toContain(`\`${skill}\` remains direct-only`)
    }
    expect(routes).toContain('| `review-automation` |')
    expect(routes).toContain('| `fix-automation` | Named Jenkins job or URL |')
    expect(routes).toContain('| `fix-automation` | Existing automation-review case and run |')
  })

  it('distinguishes informational questions from polite action requests', () => {
    const markdown = read(`skills/${ROUTER}/SKILL.md`)

    expect(markdown).toContain('"How do I create a test plan?" is informational')
    expect(markdown).toContain('"Can you create a test plan for BCIN-1234?" is actionable')
  })

  it('covers every authored skill and preserves guidance-only requests', () => {
    const routes = read(`skills/${ROUTER}/references/routes.md`)
    const linked = [...routes.matchAll(/\.\.\/\.\.\/([^/]+)\/SKILL\.md/g)]
      .map((match) => match[1])

    expect(new Set(linked)).toEqual(new Set(authoredSkills()))
    expect(routes).toContain(
      'Informational questions, quotations, status reports, and ambiguous targets',
    )
    expect(routes).toContain('Never treat routing as approval')
  })

  it('loads only an opted-in canonical child workflow', () => {
    const markdown = read(`skills/${ROUTER}/SKILL.md`)

    expect(markdown).toContain('## QA workflow entry')
    expect(markdown).toContain('Resolve the physical path of this router')
    expect(markdown).toContain('<router-real-dir>/../<skill>/SKILL.md')
    expect(markdown).toContain('<repo-root>/skills/<skill>/SKILL.md')
    expect(markdown).toContain('do not follow that workflow')
    expect(markdown).toContain('exact direct invocation')
    expect(markdown).toContain('a doc-only `echo` command as executable')
    expect(markdown).toContain('canonical `SKILL.md` path and its relevant documented invocation')
  })

  it('lets WDIO authoring resolve its environment inside the child workflow', () => {
    const routes = read(`skills/${ROUTER}/references/routes.md`)
    const authorRow = routes.split('\n').find((line) => line.startsWith('| `author-automation` |'))

    expect(authorRow).toContain('Feature, QA plan or eligible run, and automation user')
    expect(authorRow).toContain('The child resolves environment')
    expect(authorRow).not.toContain('environment flag')
  })
})
