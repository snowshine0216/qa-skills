import { describe, it, expect } from 'vitest'
import { buildDepClassifierPrompt, buildDepClassifierManifest } from '../lib/depClassifierBuilder.mjs'

const QA_PLAN_TEXT = `# BCED-4945 Feature QA Plan
- EndToEnd
  - Dashboard Testing
    - Verify import button on prompted dossier <P1>
      - Open the prompted dossier with category filter
        - Verify the prompt panel appears
    - Import CSV via dashboard <P2>
      - Upload a 3-column CSV file
        - Verify import succeeds
`

describe('depClassifierBuilder', () => {
  describe('buildDepClassifierPrompt — WIKI_INJECTED marker (Block 1)', () => {
    it('always includes WIKI_INJECTED: 0 articles (no wiki param)', () => {
      const prompt = buildDepClassifierPrompt(QA_PLAN_TEXT, 'BCED-4945', '/run/dir')
      expect(prompt).toContain('<!-- WIKI_INJECTED: 0 articles -->')
    })

    it('includes Preflight block with abort instruction', () => {
      const prompt = buildDepClassifierPrompt(QA_PLAN_TEXT, 'BCED-4945', '/run/dir')
      expect(prompt).toContain('## Preflight')
      expect(prompt).toContain('ABORT: Missing WIKI_INJECTED marker')
    })
  })

  describe('buildDepClassifierPrompt', () => {
    it('includes the QA plan text', () => {
      const prompt = buildDepClassifierPrompt(QA_PLAN_TEXT, 'BCED-4945', '/run/dir')
      expect(prompt).toContain('BCED-4945 Feature QA Plan')
      expect(prompt).toContain('Verify import button on prompted dossier')
    })

    it('includes the issue key', () => {
      const prompt = buildDepClassifierPrompt(QA_PLAN_TEXT, 'BCED-4945', '/run/dir')
      expect(prompt).toContain('BCED-4945')
    })

    it('includes the absolute output file path', () => {
      const prompt = buildDepClassifierPrompt(QA_PLAN_TEXT, 'BCED-4945', '/abs/run/dir')
      expect(prompt).toContain('/abs/run/dir/objects_to_create.json')
    })

    it('instructs to leave env_info empty for strategy objects', () => {
      const prompt = buildDepClassifierPrompt(QA_PLAN_TEXT, 'BCED-4945', '/run/dir')
      expect(prompt).toContain('env_info')
      expect(prompt).toContain('{}')
    })

    it('mandates created: false for all entries', () => {
      const prompt = buildDepClassifierPrompt(QA_PLAN_TEXT, 'BCED-4945', '/run/dir')
      expect(prompt).toContain('"created": false')
    })

    it('mandates target_path under test-data/', () => {
      const prompt = buildDepClassifierPrompt(QA_PLAN_TEXT, 'BCED-4945', '/run/dir')
      expect(prompt).toContain('test-data/')
    })

    it('says the directory already exists — no mkdir', () => {
      const prompt = buildDepClassifierPrompt(QA_PLAN_TEXT, 'BCED-4945', '/run/dir')
      expect(prompt).toContain('already exists')
      expect(prompt).not.toContain('mkdir')
    })

    it('includes examples of meaningful kebab-case file names', () => {
      const prompt = buildDepClassifierPrompt(QA_PLAN_TEXT, 'BCED-4945', '/run/dir')
      expect(prompt).toContain('test_prompt_3col.csv')
    })

    it('includes examples of meaningful PascalCase strategy object names', () => {
      const prompt = buildDepClassifierPrompt(QA_PLAN_TEXT, 'BCED-4945', '/run/dir')
      expect(prompt).toContain('QA-AttrQual-Category-Dashboard')
    })

    it('includes standalone_files and strategy_objects keys in schema', () => {
      const prompt = buildDepClassifierPrompt(QA_PLAN_TEXT, 'BCED-4945', '/run/dir')
      expect(prompt).toContain('"standalone_files"')
      expect(prompt).toContain('"strategy_objects"')
    })

    it('mentions scenarios field for consuming scenario IDs', () => {
      const prompt = buildDepClassifierPrompt(QA_PLAN_TEXT, 'BCED-4945', '/run/dir')
      expect(prompt).toContain('"scenarios"')
    })

    it('instructs to write ONLY valid JSON with no markdown', () => {
      const prompt = buildDepClassifierPrompt(QA_PLAN_TEXT, 'BCED-4945', '/run/dir')
      expect(prompt).toContain('valid JSON')
      expect(prompt).not.toContain('markdown wrapping')
    })
  })

  describe('buildDepClassifierManifest', () => {
    it('returns a spawn manifest with qa-dep-classifier agent', () => {
      const manifest = buildDepClassifierManifest('/run/dir', 'test prompt')
      expect(manifest).toHaveProperty('requests')
      expect(manifest.requests).toHaveLength(1)
      expect(manifest.requests[0].openclaw.agentName).toBe('qa-dep-classifier')
    })

    it('sets output_file to objects_to_create.json in runDir', () => {
      const manifest = buildDepClassifierManifest('/run/dir', 'test prompt')
      expect(manifest.requests[0].openclaw.args.output_file).toContain('objects_to_create.json')
      expect(manifest.requests[0].openclaw.args.output_file).toContain('/run/dir')
    })

    it('sets output_format to json', () => {
      const manifest = buildDepClassifierManifest('/run/dir', 'test prompt')
      expect(manifest.requests[0].openclaw.args.output_format).toBe('json')
    })

    it('sets the prompt as the task', () => {
      const manifest = buildDepClassifierManifest('/run/dir', 'my task prompt')
      expect(manifest.requests[0].openclaw.args.task).toBe('my task prompt')
    })

    it('includes a descriptive label', () => {
      const manifest = buildDepClassifierManifest('/run/dir', 'prompt')
      expect(manifest.requests[0].openclaw.args.label).toBe('dep-classifier')
    })
  })
})
