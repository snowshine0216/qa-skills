import { describe, expect, it } from 'vitest'
import { parseHtml, read, suiteNames, validStatuses } from './qaSkillDocumentationSupport.mjs'

const evidenceFields = [
  'command', 'prerequisite_check', 'started_at', 'finished_at', 'timezone',
  'exit_code', 'revision', 'worktree_state', 'input_tree_sha256', 'report_path',
  'report_sha256', 'freshness_check', 'status', 'blocker_or_next_action',
]

const canonicalStatuses = {
  'capability-acquisition': 'GREEN · current',
  'capability-article': 'RED · known',
  'defect-recall': 'RED · known',
  'execution-contract-shadow': 'GREEN · current',
  'feature-decision': 'GREEN · current',
  'phase2_5-integration': 'GREEN · current',
  'plan-quality': 'GREEN · approval pending',
  'qa-plan-v2': 'INCOMPLETE',
  'sibling-retrieval': 'GREEN · current',
  'wiki-retrieval': 'GREEN · current',
}

const suiteSection = (manual, suite) => manual.match(new RegExp(`## ${suite}\\n([\\s\\S]*?)(?=\\n## |$)`))?.[1] || ''
const evidenceValue = (section, field) => section.match(new RegExp(`\\| ${field} \\| ([^\\n]+) \\|`))?.[1]?.trim().replaceAll('`', '')

const isRecordedInstant = (value) => /^2026-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\+08:00$/.test(value)

describe('QA skill benchmark documentation', () => {
  it('gives every suite exactly one complete, locally-valid evidence table', () => {
    const manual = read('skills', 'qa-plan-orchestrator', 'docs', 'BENCHMARKS.md')
    for (const suite of suiteNames) {
      const section = suiteSection(manual, suite)
      expect(section).not.toBe('')
      for (const field of evidenceFields) {
        expect([...section.matchAll(new RegExp(`\\| ${field} \\|`, 'g'))]).toHaveLength(1)
      }
      expect(evidenceValue(section, 'timezone')).toBe('Asia/Shanghai')
      expect(evidenceValue(section, 'worktree_state')).toMatch(/^(clean|dirty); status_sha256=[a-f0-9]{64}$/)
      if (suite === 'plan-quality') expect(evidenceValue(section, 'input_tree_sha256')).toBe('not_run')
      else expect(evidenceValue(section, 'input_tree_sha256')).toMatch(/^[a-f0-9]{64}/)
      expect(evidenceValue(section, 'status')).toBe(canonicalStatuses[suite])

      if (suite === 'qa-plan-v2' || suite === 'plan-quality') {
        for (const field of ['started_at', 'finished_at', 'exit_code', 'report_path', 'report_sha256']) {
          expect(evidenceValue(section, field)).toBe('not_run')
        }
      } else {
        expect(evidenceValue(section, 'started_at')).toSatisfy(isRecordedInstant)
        expect(evidenceValue(section, 'finished_at')).toSatisfy(isRecordedInstant)
        expect(evidenceValue(section, 'report_path')).toMatch(/^(none \(console-only\)|benchmarks\/.+\/reports\/report\.json)$/)
      }
    }
  })

  it('uses report-path and report-digest vocabularies independently', () => {
    const manual = read('skills', 'qa-plan-orchestrator', 'docs', 'BENCHMARKS.md')
    for (const suite of suiteNames) {
      const section = suiteSection(manual, suite)
      const reportPath = evidenceValue(section, 'report_path')
      const reportDigest = evidenceValue(section, 'report_sha256')

      if (suite === 'qa-plan-v2' || suite === 'plan-quality') {
        expect(reportPath).toBe('not_run')
        expect(reportDigest).toBe('not_run')
      } else if (suite === 'capability-acquisition' || suite === 'wiki-retrieval') {
        expect(reportPath).toBe('none (console-only)')
        expect(reportDigest).toBe('not_applicable')
      } else {
        expect(reportPath).toMatch(/^benchmarks\/.+\/reports\/report\.json$/)
        expect(reportDigest).toMatch(/^[a-f0-9]{64}$/)
      }
    }
  })

  it('labels absent suite READMEs in the affected manual entries', () => {
    const manual = read('skills', 'qa-plan-orchestrator', 'docs', 'BENCHMARKS.md')
    for (const suite of ['capability-acquisition', 'execution-contract-shadow']) {
      expect(suiteSection(manual, suite)).toContain('README missing')
    }
  })

  it('documents the frozen-evidence operator boundary without adding campaign detail to the skill contract', () => {
    const readme = read('skills', 'qa-plan-orchestrator', 'benchmarks', 'plan-quality', 'README.md')
    const skill = read('skills', 'qa-plan-orchestrator', 'SKILL.md')
    const manual = read('skills', 'qa-plan-orchestrator', 'docs', 'BENCHMARKS.md')

    for (const phrase of [
      'PLAN_QUALITY_FIXTURES_DIR=skills/qa-plan-orchestrator/benchmarks/plan-quality/test/fixtures/campaign',
      'PLAN_QUALITY_OUTPUT_ROOT=output/plan-quality/golden-backtest-v1-fixture',
      '--trial 1 --attempt 1', '--exact-only', 'Production mode is the default',
      'verify/report --case <case>', 'same-attempt durable',
      'prepare', 'verify --inputs-only', 'run', 'resume', 'evaluate', 'report',
      'leases/', 'trials/', 'evaluations/', 'semantic-archives/', 'semantic-judges/',
      'reconciliation/', 'issued-receipts.json', 'knowledge-diffs/',
      'preliminary.json', 'preliminary.sha256', 'design-shadow delta',
      'Stop points', 'Recovery', 'GitHub eligibility', 'answer-key firewall', 'invalid', 'unscored',
      'qpo_bound', 'operator decision receipt', 'DISPATCH_UNCERTAIN', 'attempt-local inputs',
      'exact-before-semantic', 'canonical eligible attempts',
    ]) {
      expect(readme).toContain(phrase)
    }
    expect(readme).toContain('golden-backtest-v1')
    expect(readme).toContain('output/plan-quality/golden-backtest-v1-fixture/')
    expect(manual).toContain('plan-quality')
    expect(manual).toContain('GREEN · approval pending')
    expect(skill).toContain('frozen-evidence backtest')
    expect(skill).not.toContain('golden-backtest-v1')
  })

  it('maps each suite exactly once with a valid status', () => {
    const document = parseHtml('skills', 'qa-plan-orchestrator', 'docs', 'benchmark-map.html')
    const nodes = [...document.querySelectorAll('[data-suite]')]
    expect(nodes.map((node) => node.dataset.suite).sort()).toEqual([...suiteNames].sort())
    for (const node of nodes) {
      expect(validStatuses.has(node.dataset.status)).toBe(true)
      expect(node.dataset.status).toBe(canonicalStatuses[node.dataset.suite])
      for (const marker of ['purpose:', 'dependency:', 'command:']) expect(node.textContent).toContain(marker)
    }
    expect(document.querySelector('#report-container')).not.toBeNull()
    expect(document.querySelector('.toolbar')).not.toBeNull()
  })

  it('labels suite references accurately and keeps export controls accessible', () => {
    const document = parseHtml('skills', 'qa-plan-orchestrator', 'docs', 'benchmark-map.html')
    const actions = document.querySelector('.toolbar-actions')
    const toggle = document.querySelector('.toolbar-toggle')
    const mobileNodes = document.querySelector('.mobile-nodes')
    const mobilePlanQuality = [...document.querySelectorAll('.mobile-node')]
      .find(node => node.textContent.includes('plan-quality'))

    expect(document.body.textContent).toContain('Suite references:')
    expect(document.body.textContent).not.toContain('Known-red references: capability-article · defect-recall · feature-decision')
    expect(actions?.id).toBeTruthy()
    expect(toggle?.getAttribute('aria-controls')).toBe(actions?.id)
    expect(toggle?.getAttribute('aria-expanded')).toBe('false')
    expect(mobileNodes?.getAttribute('aria-label')).toBe('Responsive benchmark nodes')
    expect(mobilePlanQuality?.querySelector('b')?.textContent).toBe('plan-quality')
    expect(mobilePlanQuality?.textContent).toContain('GREEN · approval pending')
    expect(document.body.textContent).toContain('capability-acquisition — README missing')
    expect(document.body.textContent).toContain('execution-contract-shadow — README missing')
  })

  it('applies status precedence consistently to qa-plan-v2', () => {
    const manual = read('skills', 'qa-plan-orchestrator', 'docs', 'BENCHMARKS.md')
    const map = parseHtml('skills', 'qa-plan-orchestrator', 'docs', 'benchmark-map.html')
    const report = parseHtml('docs', 'recent-qa-skill-enhancements.html')
    const section = suiteSection(manual, 'qa-plan-v2')

    expect(manual).toContain('INCOMPLETE → STALE → BLOCKED → UNKNOWN → RED · unexpected → RED · known → GREEN · approval pending → GREEN · current')
    expect(evidenceValue(section, 'status')).toBe('INCOMPLETE')
    expect(section).toContain('STALE')
    expect(section).toContain('BLOCKED')
    expect(map.querySelector('[data-suite="qa-plan-v2"]')?.dataset.status).toBe('INCOMPLETE')
    expect(report.body.textContent).toContain('qa-plan-v2')
    expect(report.body.textContent).toContain('INCOMPLETE')
  })
})
