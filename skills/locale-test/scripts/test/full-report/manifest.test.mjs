import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { buildFullSummaryManifest } from '../../lib/full-report/manifest.mjs'
import { buildLocaleSummaryPrompt } from '../../lib/full-report/prompts.mjs'

function checks(count, scenario) {
  return Array.from({ length: count }, (_, index) => ({
    name: `${scenario} check ${index + 1}`,
    passed: index !== 0,
    detail: index === 0 ? `${scenario} exact reason — keep “quotes” and punctuation.` : 'Exact pass reason.',
  }))
}

function artifact(locale) {
  return {
    locale,
    scenario1: {
      reportPath: `/runs/s1/${locale}/report.md`,
      validationPath: `/runs/s1/${locale}/validation.json`,
      validation: { passed: false, checks: checks(14, 'S1'), findings: ['S1 finding'] },
    },
    scenario2: {
      reportPath: `/runs/s2/${locale}/report.md`,
      validationPath: `/runs/s2/${locale}/validation.json`,
      validation: { passed: false, checks: checks(34, 'S2'), findings: ['S2 finding'] },
    },
  }
}

describe('buildLocaleSummaryPrompt', () => {
  it('requires the reference structure and all 48 validation checks verbatim', () => {
    const prompt = buildLocaleSummaryPrompt(artifact('ca-ES'), '/full/ca-ES/summary.md')

    expect(prompt).toContain('# ca-ES Complete Cross-Scenario Summary')
    expect(prompt).toContain('## Sources')
    expect(prompt).toContain('## Overall counts')
    expect(prompt).toContain('## Failures only')
    expect(prompt).toContain('Scenario | Check | Reason')
    expect(prompt).toContain('## Scenario 1 Check Results')
    expect(prompt).toContain('all 14 checks')
    expect(prompt).toContain('## Scenario 2 Check Results')
    expect(prompt).toContain('all 34 checks')
    expect(prompt).toContain('## Findings')
    expect(prompt).toContain('S1 exact reason — keep “quotes” and punctuation.')
    expect(prompt).toContain('copy every check name and detail character-for-character')
    expect(prompt).toContain('/full/ca-ES/summary.md')
  })
})

describe('buildFullSummaryManifest', () => {
  it('builds sequential N+1 locale-summary-generator requests with final output last', () => {
    const outputDir = '/full'
    const artifacts = [artifact('ca-ES'), artifact('fr-BE')]

    const manifest = buildFullSummaryManifest({ artifacts, outputDir })

    expect(manifest.sequential).toBe(true)
    expect(manifest.requests).toHaveLength(artifacts.length + 1)
    expect(manifest.requests.map(request => request.dispatch.agentName)).toEqual([
      'locale-summary-generator',
      'locale-summary-generator',
      'locale-summary-generator',
    ])
    expect(manifest.requests[0].dispatch.args.output_file).toBe(join(outputDir, 'ca-ES', 'summary.md'))
    expect(manifest.requests[1].dispatch.args.output_file).toBe(join(outputDir, 'fr-BE', 'summary.md'))
    expect(manifest.requests[2].dispatch.args.output_file).toBe(join(outputDir, 'summary.md'))
    expect(manifest.requests[2].dispatch.args.task).toContain('## Environment and scope')
    expect(manifest.requests[2].dispatch.args.task).toContain('## Results')
    expect(manifest.requests[2].dispatch.args.task).toContain('## Per-locale matrix')
    expect(manifest.requests[2].dispatch.args.task).toContain('## Aggregated failures')
    expect(manifest.requests[2].dispatch.args.task).toContain('## Evidence completeness')
    expect(manifest.requests[2].dispatch.args.task).toContain('/runs/s1/ca-ES/report.md')
    expect(manifest.requests[2].dispatch.args.task).toContain('/runs/s2/fr-BE/report.md')
  })
})
