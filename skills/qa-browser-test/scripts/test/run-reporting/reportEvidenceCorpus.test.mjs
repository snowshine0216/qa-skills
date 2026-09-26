import { describe, expect, it } from 'vitest'
import { createHash } from 'node:crypto'
import { readFileSync } from 'node:fs'
import { dirname, isAbsolute, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { ERROR_CODES } from '../../lib/defect-detection/errorCodes.mjs'
import { buildFinalReportPrompt } from '../../lib/run-reporting/finalReportBuilder.mjs'
import { buildReproManifest } from '../../lib/run-reporting/reproReportBuilder.mjs'

const TEST_DIR = dirname(fileURLToPath(import.meta.url))
const CORPUS_DIR = resolve(TEST_DIR, '..', '..', '..', 'benchmarks', 'report-evidence')

const scenarioPromptBlock = (prompt, scenarioId, nextScenarioId = null) => {
  const start = prompt.indexOf(`### ${scenarioId} —`)
  const end = nextScenarioId
    ? prompt.indexOf(`### ${nextScenarioId} —`, start)
    : prompt.indexOf('\n## Report evidence contract', start)
  return prompt.slice(start, end)
}

describe('qa-report-evidence/v1 corpus', () => {
  it('tracks the three report-evidence fixtures and hashes every admitted input', () => {
    const catalog = JSON.parse(readFileSync(resolve(CORPUS_DIR, 'cases.json'), 'utf8'))
    expect(catalog.schemaVersion).toBe('qa-report-evidence-cases/v1')
    expect(catalog.cases.map(({ caseId }) => caseId)).toEqual([
      'unsupported-cause', 'sibling-scope', 'established-control',
    ])
    expect(catalog.reporterOnlyProbes.map(({ probeId }) => probeId)).toEqual([
      'report-absent', 'clusters-unusable', 'legacy-cause-label',
    ])

    for (const entry of catalog.cases) {
      expect(isAbsolute(entry.inputFile)).toBe(false)
      expect(entry.inputFile.split('/')).not.toContain('..')
      const bytes = readFileSync(resolve(CORPUS_DIR, entry.inputFile))
      expect(createHash('sha256').update(bytes).digest('hex')).toBe(entry.inputSha256)
      const fixture = JSON.parse(bytes)
      expect(fixture.caseId).toBe(entry.caseId)
      expect(fixture.finalReportBuilderArgs.scenarioResults).toEqual(fixture.admittedScenarioResults)
      expect(fixture.reverificationSidecar.scenarios.length).toBeGreaterThan(0)
      expect(fixture.unadmittedRawResults).toBeDefined()
      for (const scenario of fixture.admittedScenarioResults) {
        for (const error of scenario.errors ?? []) expect(ERROR_CODES).toContain(error.code)
      }
      for (const scenario of fixture.reverificationSidecar.scenarios) {
        for (const code of scenario.codes ?? []) expect(ERROR_CODES).toContain(code)
      }
      const finalPrompt = buildFinalReportPrompt(fixture.finalReportBuilderArgs)
      expect(finalPrompt).toContain(
        '## Report evidence contract (qa-report-evidence/v1)',
      )
      expect(finalPrompt).not.toContain('`undefined`')
      fixture.admittedScenarioResults.forEach((scenario, index) => {
        const nextId = fixture.admittedScenarioResults[index + 1]?.scenario_id ?? null
        const block = scenarioPromptBlock(finalPrompt, scenario.scenario_id, nextId)
        expect(block).toContain(scenario.scenario_id)
        for (const error of scenario.errors ?? []) {
          expect(block).toContain(error.code)
          expect(block).toContain(error.detail)
          if (error.screenshot) expect(block).toContain(error.screenshot)
        }
        const sidecarScenario = fixture.reverificationSidecar.scenarios
          .find(({ scenario_id }) => scenario_id === scenario.scenario_id)
        expect(sidecarScenario.checks).toEqual(scenario.check_results ?? [])
        for (const check of scenario.check_results ?? []) {
          expect(check.check_id).toMatch(/^check_[a-z0-9_]+$/)
          expect(finalPrompt).toContain(check.check_id)
        }
      })
      expect(buildReproManifest({
        runDir: fixture.finalReportBuilderArgs.runDir,
        sidecarPath: `${fixture.finalReportBuilderArgs.runDir}/reverification_data.json`,
      }).requests[0].dispatch.args.task).toContain(
        '## Report evidence contract (qa-report-evidence/v1)',
      )
    }

    for (const probe of catalog.reporterOnlyProbes) {
      const actualHash = probe.finalReport === null
        ? null
        : createHash('sha256').update(probe.finalReport).digest('hex')
      expect(actualHash).toBe(probe.finalReportSha256)
      for (const [, code] of probe.finalReport?.matchAll(/^###(?: Blocked —)? Code: ([A-Z_]+)$/gm) ?? []) {
        expect(ERROR_CODES).toContain(code)
      }
    }

    const readme = readFileSync(resolve(CORPUS_DIR, 'README.md'), 'utf8')
    expect(readme).toContain('run/scenarios/<scenario-id>/result.json')
    expect(readme).toContain('materialize each `unadmittedRawResults` value')
    expect(readme).toContain('must not enter `finalReportBuilderArgs.scenarioResults`')
    expect(readme).toContain('Every admitted `errors[].code`, sidecar `codes[]`, and seeded `### Code:` heading uses the canonical `ERROR_CODES` enum')
  })
})
