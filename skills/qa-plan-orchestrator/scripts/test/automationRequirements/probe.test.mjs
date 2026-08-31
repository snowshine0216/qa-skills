import { afterEach, describe, expect, it } from 'vitest'
import { spawnSync } from 'node:child_process'
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { NODE_TIMEOUT_MS } from '../../../../../test-support/childTimeouts.mjs'
import {
  parseProbeArgs,
  runAutomationRequirementsProbe,
} from '../../automationRequirementsProbe.mjs'
import { planSha256 } from '../../lib/automationRequirements/schema.mjs'
import { prepareAutomationRequirements } from '../../lib/automationRequirements/emission.mjs'

const SKILL_ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..', '..')
const PROBE = join(SKILL_ROOT, 'scripts', 'automationRequirementsProbe.mjs')
const FEATURE_ID = 'FEAT-1'
const PAIRED = [
  `${FEATURE_ID} Catalog stamp`,
  '- Catalog',
  '    - Open',
  '        * <P1> First-open consumption shows a stamp',
  '            - Applies to: Library-Report/consumption',
  '                - Open the catalog item the first time',
  '                    - The stamp is a valid timestamp',
  '',
].join('\n')
const PURPOSE_ONLY = [
  `${FEATURE_ID} Purpose only`,
  '- Catalog',
  '    - Open',
  '        * <P1> Purpose-looking open',
  '            - Applies to: Library-Report/authoring',
  '                - Open the item',
  '',
].join('\n')

const run = (args) => spawnSync(process.execPath, [PROBE, ...args], {
  cwd: SKILL_ROOT,
  encoding: 'utf8',
  timeout: NODE_TIMEOUT_MS,
})

describe('parseProbeArgs', () => {
  it('parses project and verify invocations', () => {
    expect(parseProbeArgs(['project', '--feature', FEATURE_ID, '--plan', 'plan.md', '--out', 'out.json']))
      .toEqual({
        command: 'project',
        featureId: FEATURE_ID,
        planPath: 'plan.md',
        outPath: 'out.json',
        sidecarPath: '',
      })
    expect(parseProbeArgs(['verify', '--feature', FEATURE_ID, '--plan', 'plan.md', '--sidecar', 'sidecar.json']))
      .toEqual({
        command: 'verify',
        featureId: FEATURE_ID,
        planPath: 'plan.md',
        outPath: '',
        sidecarPath: 'sidecar.json',
      })
  })

  it('refuses missing command, missing required flags, and unknown flags', () => {
    expect(() => parseProbeArgs([])).toThrow(/Usage/)
    expect(() => parseProbeArgs(['project', '--plan', 'plan.md'])).toThrow(/Usage/)
    expect(() => parseProbeArgs(['verify', '--feature', FEATURE_ID, '--plan', 'plan.md'])).toThrow(/Usage/)
    expect(() => parseProbeArgs(['project', '--feature', FEATURE_ID, '--plan', 'plan.md', '--wat']))
      .toThrow(/unknown argument/)
  })
})

describe('runAutomationRequirementsProbe', () => {
  const dirs = []
  afterEach(() => { while (dirs.length) rmSync(dirs.pop(), { recursive: true, force: true }) })

  function seed(planText) {
    const dir = mkdtempSync(join(tmpdir(), 'automation-req-probe-'))
    dirs.push(dir)
    const planPath = join(dir, 'qa_plan_final.md')
    writeFileSync(planPath, planText)
    return { dir, planPath }
  }

  it('project writes a hash-bound sidecar and exits 0', async () => {
    const { planPath, dir } = seed(PAIRED)
    const outPath = join(dir, 'qa_automation_requirements.json')
    const lines = []
    const code = await runAutomationRequirementsProbe(
      ['project', '--feature', FEATURE_ID, '--plan', planPath, '--out', outPath],
      { log: (line) => lines.push(String(line)), error: (line) => lines.push(String(line)) },
    )
    expect(code).toBe(0)
    const sidecar = JSON.parse(readFileSync(outPath, 'utf8'))
    expect(sidecar.plan_sha256).toBe(planSha256(PAIRED))
    expect(sidecar.requirements).toHaveLength(1)
  })

  it('project exits 1 when the plan fails automation-requirements validation', async () => {
    const { planPath } = seed(PURPOSE_ONLY)
    await expect(runAutomationRequirementsProbe(
      ['project', '--feature', FEATURE_ID, '--plan', planPath],
      { log: () => {}, error: () => {} },
    )).rejects.toThrow(/automation requirements invalid/)
  })

  it('verify prints PASS and exits 0 when the sidecar matches the plan bytes', async () => {
    const { planPath, dir } = seed(PAIRED)
    const sidecarPath = join(dir, 'qa_automation_requirements.json')
    writeFileSync(sidecarPath, `${JSON.stringify(prepareAutomationRequirements({
      featureId: FEATURE_ID, planText: PAIRED,
    }), null, 2)}\n`)
    const lines = []
    const code = await runAutomationRequirementsProbe(
      ['verify', '--feature', FEATURE_ID, '--plan', planPath, '--sidecar', sidecarPath],
      { log: (line) => lines.push(String(line)), error: (line) => lines.push(String(line)) },
    )
    expect(code).toBe(0)
    expect(lines.join('\n')).toMatch(/^PASS\b/m)
  })

  it('verify prints FAIL and exits 1 when plan_sha256 does not match the plan bytes', async () => {
    const { planPath, dir } = seed(PAIRED)
    const sidecar = prepareAutomationRequirements({ featureId: FEATURE_ID, planText: PAIRED })
    const sidecarPath = join(dir, 'qa_automation_requirements.json')
    writeFileSync(sidecarPath, `${JSON.stringify({ ...sidecar, plan_sha256: '0'.repeat(64) }, null, 2)}\n`)
    const lines = []
    const code = await runAutomationRequirementsProbe(
      ['verify', '--feature', FEATURE_ID, '--plan', planPath, '--sidecar', sidecarPath],
      { log: (line) => lines.push(String(line)), error: (line) => lines.push(String(line)) },
    )
    expect(code).toBe(1)
    expect(lines.join('\n')).toMatch(/^FAIL\b/m)
  })
})

describe('the main guard actually fires', () => {
  it('exits 2 with usage on a bad invocation', () => {
    const result = run([])
    expect(result.status).toBe(2)
    expect(`${result.stderr}${result.stdout}`).toMatch(/Usage/)
  })

  it('exits 1 when project validation fails', () => {
    const dir = mkdtempSync(join(tmpdir(), 'automation-req-probe-main-'))
    try {
      const planPath = join(dir, 'qa_plan_final.md')
      writeFileSync(planPath, PURPOSE_ONLY)
      const result = run(['project', '--feature', FEATURE_ID, '--plan', planPath])
      expect(result.status).toBe(1)
      expect(`${result.stderr}${result.stdout}`).toMatch(/automation requirements invalid/)
    } finally {
      rmSync(dir, { recursive: true, force: true })
    }
  })
})
