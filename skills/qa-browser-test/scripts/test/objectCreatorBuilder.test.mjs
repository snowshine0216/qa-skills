import { describe, it, expect } from 'vitest'
import {
  buildObjectCreatorPrompt,
  buildObjectCreatorRequest,
} from '../lib/objectCreatorBuilder.mjs'
import { USAGE_REPORTING_INSTRUCTION } from '../../../../lib/cost-tracker/usageReportingInstruction.mjs'

const sampleObj = {
  name: 'QA-PromptN-FivePrompt-Dashboard',
  object_type: 'dashboard',
  target_location: '/Shared Reports/BCFR-3695/',
  when_to_use: 'Five-prompt dossier with auto-text tokens.',
  creation_steps: 'Create a dossier with five distinct element prompts.',
  scenarios: ['e2e-all-prompts-full-access'],
  creation_profile: 'admin-shared',
  env_info: {
    role: 'library',
    project: 'MicroStrategy Tutorial',
    target_path: 'Shared Reports/_strategy-test/BCFR-3695',
    url: 'https://tec-l-1183620.labs.microstrategy.com/MicroStrategyLibrary',
    username: 'mstr1',
    password: '123456',
    supporting_objects: [],
  },
}

const opts = { strategyTestRunDir: '/tmp/strategy-test/runs/R1' }

describe('buildObjectCreatorPrompt', () => {
  it('includes the object name, type, creation_steps, and target location', () => {
    const prompt = buildObjectCreatorPrompt(sampleObj, '/tmp/runs/R1', opts)
    expect(prompt).toContain('QA-PromptN-FivePrompt-Dashboard')
    expect(prompt).toContain('dashboard')
    expect(prompt).toContain('Create a dossier with five distinct element prompts.')
    expect(prompt).toContain('/Shared Reports/BCFR-3695/')
  })

  it('includes the absolute objects_to_create_path so bookkeeping has a target', () => {
    const prompt = buildObjectCreatorPrompt(sampleObj, '/tmp/runs/R1', opts)
    expect(prompt).toContain('/tmp/runs/R1/objects_to_create.json')
  })

  it('includes the absolute output_file path so the agent writes object_result_<name>.json', () => {
    const prompt = buildObjectCreatorPrompt(sampleObj, '/tmp/runs/R1', opts)
    expect(prompt).toContain('/tmp/runs/R1/object_result_QA-PromptN-FivePrompt-Dashboard.json')
  })

  it('appends USAGE_REPORTING_INSTRUCTION at the end of the prompt', () => {
    const prompt = buildObjectCreatorPrompt(sampleObj, '/tmp/runs/R1', opts)
    expect(prompt).toContain(USAGE_REPORTING_INSTRUCTION)
    expect(prompt.trimEnd().endsWith(USAGE_REPORTING_INSTRUCTION.trimEnd())).toBe(true)
  })

  it('embeds env_info JSON-encoded so the agent gets URL/credentials inline', () => {
    const prompt = buildObjectCreatorPrompt(sampleObj, '/tmp/runs/R1', opts)
    expect(prompt).toContain(JSON.stringify(sampleObj.env_info, null, 2))
  })

  it('throws when strategyTestRunDir is not provided', () => {
    expect(() => buildObjectCreatorPrompt(sampleObj, '/tmp/runs/R1', {})).toThrow(/strategyTestRunDir is required/)
  })

  it('instructs the agent to include started_at and completed_at in the result JSON for cost attribution', () => {
    const prompt = buildObjectCreatorPrompt(sampleObj, '/tmp/runs/R1', opts)
    expect(prompt).toContain('started_at')
    expect(prompt).toContain('completed_at')
  })
})

describe('buildObjectCreatorRequest', () => {
  it('returns an openclaw entry with agentName qa-object-creator', () => {
    const entry = buildObjectCreatorRequest(sampleObj, '/tmp/runs/R1', 0, opts)
    expect(entry.openclaw.agentName).toBe('qa-object-creator')
  })

  it('uses object_result_<name>.json as the output_file', () => {
    const entry = buildObjectCreatorRequest(sampleObj, '/tmp/runs/R1', 0, opts)
    expect(entry.openclaw.args.output_file).toBe('/tmp/runs/R1/object_result_QA-PromptN-FivePrompt-Dashboard.json')
  })

  it('uses output_format json so the orchestrator parses the sentinel file', () => {
    const entry = buildObjectCreatorRequest(sampleObj, '/tmp/runs/R1', 0, opts)
    expect(entry.openclaw.args.output_format).toBe('json')
  })

  it('embeds the prompt in args.task verbatim', () => {
    const expectedPrompt = buildObjectCreatorPrompt(sampleObj, '/tmp/runs/R1', opts)
    const entry = buildObjectCreatorRequest(sampleObj, '/tmp/runs/R1', 0, opts)
    expect(entry.openclaw.args.task).toBe(expectedPrompt)
  })

  it('includes a label that identifies the object', () => {
    const entry = buildObjectCreatorRequest(sampleObj, '/tmp/runs/R1', 4, opts)
    expect(entry.openclaw.args.label).toBe('create-object-5-QA-PromptN-FivePrompt-Dashboard')
  })
})
