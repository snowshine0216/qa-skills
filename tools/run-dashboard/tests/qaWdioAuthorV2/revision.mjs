import { createHash } from 'node:crypto'
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { renderAutomationPlan } from '../../../../skills/qa-wdio-author/scripts/lib/plan/renderAutomationPlan.mjs'
import { haltedFixture } from './lifecycle.mjs'
import { FEATURE } from './seed.mjs'

const FIXTURES = resolveFixtures()
const V2_CONTRACT = readJson('v2-actionable.json')
const V1_CONTRACT = readJson('tc-shape.json')
export const FEEDBACK_TEXT = 'Please keep the authoring filter step and add an explicit expected timestamp.\n'
export const FEEDBACK_SHA256 = createHash('sha256').update(FEEDBACK_TEXT, 'utf8').digest('hex')
export const PROCEDURE_ACTION = 'Alter a report filter in authoring mode and execute the report'
export const PROCEDURE_EXPECTED = 'The grid changes and Last Updated remains a valid timestamp'
export const PRIOR_PURPOSE = 'Prior revision purpose-only first-open coverage'
export const REQUIREMENT_ID = 'operator-request-04'

function resolveFixtures() {
  return join(
    dirname(fileURLToPath(import.meta.url)),
    '../../../../skills/qa-wdio-author/scripts/test/contract/fixtures',
  )
}

function readJson(name) {
  return JSON.parse(readFileSync(join(FIXTURES, name), 'utf8'))
}

function writeJson(path, value) {
  mkdirSync(dirname(path), { recursive: true })
  writeFileSync(path, `${JSON.stringify(value, null, 2)}\n`, 'utf8')
}

function writeText(path, text) {
  mkdirSync(dirname(path), { recursive: true })
  writeFileSync(path, text, 'utf8')
}

function taskFor(contract) {
  return {
    env: 'pq2sm',
    env_url: 'https://library.example.test/MicroStrategyLibrary/',
    automation_user: 'tqmsuser',
  }
}

export function currentV2Plan() {
  return renderAutomationPlan({
    contract: V2_CONTRACT,
    task: taskFor(V2_CONTRACT),
    parsed: { feature: FEATURE },
  })
}

export function priorV2Plan() {
  return [
    `# Automation plan — ${FEATURE} (prior revision)`,
    '',
    `Purpose: ${PRIOR_PURPOSE}`,
    '',
    'This archived plan had no procedure steps.',
    '',
  ].join('\n')
}

export function requirementsSidecar() {
  return {
    requirements: [
      {
        id: REQUIREMENT_ID,
        source_kind: 'qpo_sidecar',
        title: 'Authoring filter alteration and consumption round trip',
        priority: 'P2',
        targets: [
          { surface: 'Library-Report', mode: 'authoring' },
          { surface: 'Library-Report', mode: 'consumption' },
        ],
        steps: [{ action: PROCEDURE_ACTION, expected: PROCEDURE_EXPECTED }],
      },
    ],
  }
}

export function writeV2RevisionArtifacts(runDir) {
  writeJson(join(runDir, 'ledger', 'automation_contract.json'), V2_CONTRACT)
  writeText(join(runDir, 'work', 'automation_plan.md'), currentV2Plan())
  writeText(join(runDir, 'context', 'plan_feedback', 'r1.md'), FEEDBACK_TEXT)
  writeJson(join(runDir, 'context', 'plan_feedback', 'r1.json'), {
    round: 1,
    source_path: '/tmp/plan-feedback-r1.md',
    sha256: FEEDBACK_SHA256,
    captured_at: '2026-08-31T12:00:00.000Z',
    byte_length: Buffer.byteLength(FEEDBACK_TEXT, 'utf8'),
  })
  writeJson(join(runDir, 'ledger', 'history', 'r1', 'automation_contract.json'), {
    ...V1_CONTRACT,
    selected_cases: [{
      ...V1_CONTRACT.selected_cases[0],
      purpose: PRIOR_PURPOSE,
    }],
  })
  writeText(join(runDir, 'ledger', 'history', 'r1', 'automation_plan.md'), priorV2Plan())
  writeJson(join(runDir, 'context', 'automation_requirements.json'), requirementsSidecar())
}

export function writeV1ResumeArtifacts(runDir) {
  writeJson(join(runDir, 'ledger', 'automation_contract.json'), V1_CONTRACT)
  writeText(join(runDir, 'work', 'automation_plan.md'), renderAutomationPlan({
    contract: V1_CONTRACT,
    task: taskFor(V1_CONTRACT),
    parsed: { feature: FEATURE },
  }))
}

export function v2RevisionFixture(args) {
  const built = haltedFixture(args)
  writeV2RevisionArtifacts(args.runDir)
  return built
}

export function v1ResumeFixture(args) {
  const built = haltedFixture(args)
  writeV1ResumeArtifacts(args.runDir)
  return built
}
