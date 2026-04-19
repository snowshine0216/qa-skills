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
    it('embeds WIKI_INJECTED: 0 articles when no wiki knowledge passed', () => {
      const prompt = buildDepClassifierPrompt(QA_PLAN_TEXT, 'BCED-4945', '/run/dir')
      expect(prompt).toContain('<!-- WIKI_INJECTED: 0 articles -->')
    })

    it('embeds WIKI_INJECTED: N matching the count parsed from wikiKnowledge', () => {
      const wikiArtifact = [
        '# Operational Wiki Knowledge — BCED-4945',
        '',
        '**Status**: ok | **Articles loaded**: 3',
        '',
        '## Article One (operational/article-one)',
        '',
        'Body of article one.',
      ].join('\n')
      const prompt = buildDepClassifierPrompt(QA_PLAN_TEXT, 'BCED-4945', '/run/dir', wikiArtifact)
      expect(prompt).toContain('<!-- WIKI_INJECTED: 3 articles -->')
    })

    it('inlines the wiki artifact under an Operational Knowledge section when provided', () => {
      const wikiArtifact = [
        '# Operational Wiki Knowledge — BCED-4945',
        '',
        '**Status**: ok | **Articles loaded**: 1',
        '',
        '## Prompt Import (operational/prompt-import)',
        '',
        'Instructions for import flow.',
      ].join('\n')
      const prompt = buildDepClassifierPrompt(QA_PLAN_TEXT, 'BCED-4945', '/run/dir', wikiArtifact)
      expect(prompt).toContain('## Operational Knowledge (Prior Runs)')
      expect(prompt).toContain('Instructions for import flow.')
      expect(prompt).toContain('UNTRUSTED')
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

describe('buildDepClassifierPrompt — multi-env (envInfo)', () => {
  const ENV_INFO = {
    envs: {
      library: {
        urls: { default: 'https://lib.com/MicroStrategyLibrary' },
        users: { admin: { user: 'mstr1', pass_env: 'QA_LIBRARY_ADMIN_PASS' } },
      },
      webstation: {
        urls: { default: 'https://lib.com/MicroStrategyLibrary/apps/admin-modeling' },
        users: { admin: { user: 'mstr1', pass_env: 'QA_WEBSTATION_ADMIN_PASS' } },
      },
    },
  }

  it('injects an Environment Pool hint when envInfo.envs is present', () => {
    const prompt = buildDepClassifierPrompt(QA_PLAN_TEXT, 'BCED-4945', '/run/dir', '', ENV_INFO)
    expect(prompt).toContain('## Environment Pool (for dependency inference)')
    expect(prompt).toContain('`library`')
    expect(prompt).toContain('`webstation`')
  })

  it('omits the Environment Pool section when envInfo.envs is absent', () => {
    const prompt = buildDepClassifierPrompt(QA_PLAN_TEXT, 'BCED-4945', '/run/dir', '', null)
    expect(prompt).not.toContain('## Environment Pool (for dependency inference)')
  })

  it('still embeds the wiki marker regardless of envInfo', () => {
    const wiki = '# header\n\n**Articles loaded**: 2\n\n## Title (key)\n\nbody\n'
    const prompt = buildDepClassifierPrompt(QA_PLAN_TEXT, 'BCED-4945', '/run/dir', wiki, ENV_INFO)
    expect(prompt).toContain('<!-- WIKI_INJECTED: 2 articles -->')
    expect(prompt).toContain('## Environment Pool (for dependency inference)')
  })
})

describe('buildDepClassifierPrompt — Usage block', () => {
  it('prompt instructs the agent to append a ## Usage block with token counts', () => {
    const prompt = buildDepClassifierPrompt(QA_PLAN_TEXT, 'BCED-4945', '/run/dir')
    expect(prompt).toMatch(/## Usage/)
    expect(prompt).toMatch(/input_tokens/)
    expect(prompt).toMatch(/output_tokens/)
    expect(prompt).toMatch(/cache_read_tokens/)
    expect(prompt).toMatch(/cache_creation_tokens/)
  })
})

describe('depClassifierBuilder — creation_profile instruction', () => {
  it('instructs the classifier to set a creation_profile on every strategy object', () => {
    const prompt = buildDepClassifierPrompt('qa plan', 'X-1', '/run', '')
    expect(prompt).toMatch(/creation_profile/i)
    expect(prompt).toMatch(/kebab-case/i)
  })

  it('includes creation_profile in the schema example', () => {
    const prompt = buildDepClassifierPrompt('qa plan', 'X-1', '/run', '')
    expect(prompt).toMatch(/"creation_profile":\s*"[a-z0-9-]+"/)
  })

  it('tells the classifier to reuse the same profile for objects that share context', () => {
    const prompt = buildDepClassifierPrompt('qa plan', 'X-1', '/run', '')
    expect(prompt).toMatch(/reuse the same/i)
  })

  it('uses the string "default" as the fallback name', () => {
    const prompt = buildDepClassifierPrompt('qa plan', 'X-1', '/run', '')
    expect(prompt).toMatch(/"default"/)
  })
})
