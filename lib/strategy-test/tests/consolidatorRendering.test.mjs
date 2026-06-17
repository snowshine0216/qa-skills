// lib/strategy-test/tests/consolidatorRendering.test.mjs
import { describe, it, expect } from 'vitest'
import {
  renderSnippetFragment,
  renderScaffold,
  humanizeBasename,
} from '../consolidatorRendering.mjs'

const finding = {
  captured_at: '2026-04-23T10:42:00Z',
  type: 'workflow',
  surface: 'bi-web',
  proposed_destination: 'domain-skills/bi-web/prompt-editor.md',
  evidence: 'manual run',
  finding: 'Qualification tab uses Allow element import',
  snippet: 'click(x,y)',
  why: 'label differs',
}

describe('humanizeBasename', () => {
  it('strips .md and replaces separators with spaces', () => {
    expect(humanizeBasename('prompt-editor.md')).toBe('prompt editor')
    expect(humanizeBasename('my_topic.md')).toBe('my topic')
    expect(humanizeBasename('nested/path/alpha-beta_gamma.md')).toBe('alpha beta gamma')
  })
})

describe('renderSnippetFragment', () => {
  it('renders heading, code fence, evidence, trailing newline (no why)', () => {
    const out = renderSnippetFragment(finding)
    expect(out).toBe([
      '## Qualification tab uses Allow element import',
      '',
      '```text',
      'click(x,y)',
      '```',
      '',
      'Evidence: manual run',
      '',
    ].join('\n'))
  })

  it('does not emit a Why line even when the finding carries a why field', () => {
    expect(renderSnippetFragment(finding)).not.toContain('Why:')
  })

  it('preserves multi-line snippet content verbatim inside the fence', () => {
    const f = { ...finding, snippet: 'line1\nline2' }
    const out = renderSnippetFragment(f)
    expect(out).toContain('```text\nline1\nline2\n```')
  })
})

describe('renderScaffold', () => {
  it('emits bold **Purpose:** + bold **Related:** with markdown link when parent README exists', () => {
    const scaffold = renderScaffold({ finding, parentReadmeExists: true })
    expect(scaffold).toContain('**Purpose:** Durable notes for prompt editor on bi-web.')
    expect(scaffold).toContain('**Related:** [./README.md](./README.md)')
  })

  it('emits **Related:** with no value when no parent README', () => {
    const scaffold = renderScaffold({ finding, parentReadmeExists: false })
    const lines = scaffold.split('\n')
    expect(lines).toContain('**Related:**')
  })

  it('header is followed by a blank line before content', () => {
    const scaffold = renderScaffold({ finding, parentReadmeExists: true })
    const blankIdx = scaffold.split('\n').findIndex(
      (l, i, arr) => i > 0 && arr[i - 1].startsWith('**Related:**') && l === ''
    )
    expect(blankIdx).toBeGreaterThan(-1)
  })
})
