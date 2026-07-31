import { describe, expect, it } from 'vitest'
import { read } from './qaSkillDocumentationSupport.mjs'

const consolidationContracts = [
  {
    skill: 'skills/strategy-test/SKILL.md',
    reference: 'interaction-skills/browser-session-routing.md',
    markers: ['reuse before launch', 'exact session-name match', 'open --persistent'],
  },
  {
    skill: 'skills/qa-plan-orchestrator/SKILL.md',
    reference: 'references/calibration-checklist.md',
    markers: ['three EndToEnd scenarios per feature surface', 'design-document surface'],
  },
  {
    skill: 'skills/eks-env/SKILL.md',
    reference: 'references/operations-triage.md',
    markers: ['k3s-env', 'eks-doctor', 'FieldManagerConflict'],
  },
  {
    skill: 'skills/jira-cli/SKILL.md',
    reference: 'references/strategyagile.md',
    markers: ['parent =', '/rest/api/3/search/jql', 'approximate-count'],
  },
]

describe('playbook consolidation routing', () => {
  for (const contract of consolidationContracts) {
    it(`routes ${contract.skill} to ${contract.reference}`, () => {
      const skillText = read(...contract.skill.split('/'))
      const referenceText = read(
        ...contract.skill.split('/').slice(0, -1),
        ...contract.reference.split('/'),
      )

      expect(skillText).toContain(`](${contract.reference})`)
      for (const marker of contract.markers) {
        expect(referenceText.toLowerCase()).toContain(marker.toLowerCase())
      }
    })
  }

  it('defines k3s-env as a discoverable, executable skill', () => {
    const skillText = read('skills', 'k3s-env', 'SKILL.md')

    expect(skillText).toContain('name: k3s-env')
    expect(skillText).toContain('version: 0.1.0')
    expect(skillText).toContain('command: bash skills/k3s-env/scripts/run.sh')
    expect(skillText).toContain('references/certificate-rotation.md')
    expect(skillText).toContain('proactive')

    const rotationText = read('skills', 'k3s-env', 'references', 'certificate-rotation.md')
    expect(rotationText).toContain('v1.32')
    expect(rotationText).toContain('90 days')
    expect(rotationText).toContain('v1.34')
    expect(rotationText).toContain('120 days')
  })

  it('does not collect canonical skill tests again through .agents symlinks', () => {
    const configText = read('vitest.config.js')

    expect(configText).toContain('.agents/skills/**')
  })

  it('matches browser session names literally in every executable guard', () => {
    const guardFiles = [
      ['skills', 'strategy-test', 'SKILL.md'],
      ['skills', 'strategy-test', 'interaction-skills', 'browser-session-routing.md'],
      ['skills', 'strategy-test', 'interaction-skills', 'named-session.md'],
    ]

    for (const pathParts of guardFiles) {
      const text = read(...pathParts)
      expect(text).toContain('SESSION_LIST="$(playwright-cli list 2>/dev/null)" || {')
      expect(text).toContain('awk -v wanted="$SESSION"')
      expect(text).toContain('socket probe failed; do not continue')
      expect(text).not.toMatch(/grep\s+-qE[^\n]*\$\{SESSION\}/)
    }

    const namedSessionText = read(
      'skills',
      'strategy-test',
      'interaction-skills',
      'named-session.md',
    )
    expect(namedSessionText).toContain('HISTORICAL ANTI-PATTERN — DO NOT EXECUTE')
  })
})
