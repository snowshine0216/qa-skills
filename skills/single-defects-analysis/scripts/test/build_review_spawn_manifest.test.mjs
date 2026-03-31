import { it, expect } from 'vitest'
import { buildManifest, buildPrompt } from '../lib/build_review_spawn_manifest.mjs'

const RUN_DIR = '/tmp/test-run'
const ISSUE_KEY = 'BCIN-7838'
const DRAFT_CONTENT = '## FC Steps\n\n1. Open the page\n2. Verify the result'
const REVIEW_OUTPUT = `${RUN_DIR}/context/plan_review_notes.md`

it('buildManifest: uses qa-reviewer agentName', () => {
  const manifest = buildManifest('review task', RUN_DIR, ISSUE_KEY)
  expect(manifest.requests[0].openclaw.agentName).toBe('qa-reviewer')
})

it('buildManifest: output_file is inside openclaw.args (not top-level)', () => {
  const manifest = buildManifest('review task', RUN_DIR, ISSUE_KEY)
  const req = manifest.requests[0]
  // Must be inside args — spawn-stub.mjs reads req.openclaw.args.output_file
  expect(req.openclaw.args.output_file).toBe(REVIEW_OUTPUT)
  expect(req.openclaw.args.output_file).toBeTruthy()
})

it('buildManifest: version is 1', () => {
  const manifest = buildManifest('review task', RUN_DIR, ISSUE_KEY)
  expect(manifest.version).toBe(1)
})

it('buildPrompt: inlines draft content inside <draft-content> delimiters', () => {
  const prompt = buildPrompt(DRAFT_CONTENT, RUN_DIR, ISSUE_KEY)
  expect(prompt).toContain('<draft-content>')
  expect(prompt).toContain(DRAFT_CONTENT)
  expect(prompt).toContain('</draft-content>')
})

it('buildPrompt: includes all 5 rubric criteria', () => {
  const prompt = buildPrompt(DRAFT_CONTENT, RUN_DIR, ISSUE_KEY)
  expect(prompt).toContain('Coverage')
  expect(prompt).toContain('Duplication')
  expect(prompt).toContain('Clarity')
  expect(prompt).toContain('Reproducibility')
  expect(prompt).toContain('Risk Proportionality')
})

it('buildPrompt: instructs to write only to output file', () => {
  const prompt = buildPrompt(DRAFT_CONTENT, RUN_DIR, ISSUE_KEY)
  expect(prompt).toMatch(/write only to the output file|do not edit the draft/i)
})

it('buildPrompt: instructs to output a score', () => {
  const prompt = buildPrompt(DRAFT_CONTENT, RUN_DIR, ISSUE_KEY)
  expect(prompt).toMatch(/score/i)
})
