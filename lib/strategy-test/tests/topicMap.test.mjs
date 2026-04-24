// lib/strategy-test/tests/topicMap.test.mjs
import { describe, it, expect } from 'vitest'
import {
  classifyTopicMapSection,
  formatTopicMapEntry,
  upsertTopicMapEntry,
  updateTopicMapPathForGrowth,
} from '../topicMap.mjs'

const skeleton = `# strategy-test

## Topic map

### By workflow

- \`workflows/cost-recording.md\` — Cost recording workflow

### By surface

- \`domain-skills/bi-web/README.md\` — BI Web surface

### By UI mechanic

- \`interaction-skills/dropdowns.md\` — Dropdowns

### Benchmarks

`

describe('classifyTopicMapSection', () => {
  it.each([
    ['workflows/x.md', 'By workflow'],
    ['domain-skills/bi-web/README.md', 'By surface'],
    ['domain-skills/bi-web/prompt-editor.md', 'By UI mechanic'],
    ['interaction-skills/x.md', 'By UI mechanic'],
    ['benchmarks/x.md', 'Benchmarks'],
    ['other/x.md', null],
  ])('%s -> %s', (frag, expected) => {
    expect(classifyTopicMapSection(frag)).toBe(expected)
  })
})

describe('formatTopicMapEntry', () => {
  it('renders a backtick-wrapped path with em-dash separator', () => {
    expect(formatTopicMapEntry('domain-skills/bi-web/prompt-editor.md', 'Prompt editor'))
      .toBe('- `domain-skills/bi-web/prompt-editor.md` — Prompt editor')
  })
})

describe('upsertTopicMapEntry', () => {
  it('inserts a new entry at the end of its section', () => {
    const out = upsertTopicMapEntry(skeleton, {
      fragment: 'domain-skills/bi-web/prompt-editor.md',
      summary: 'Prompt editor notes',
    })
    expect(out).toContain('- `domain-skills/bi-web/prompt-editor.md` — Prompt editor notes')
    // Must be under ### By UI mechanic
    const byUiIdx = out.indexOf('### By UI mechanic')
    const benchIdx = out.indexOf('### Benchmarks')
    const entryIdx = out.indexOf('prompt-editor.md')
    expect(entryIdx).toBeGreaterThan(byUiIdx)
    expect(entryIdx).toBeLessThan(benchIdx)
  })

  it('leaves existing entry summary untouched', () => {
    const out = upsertTopicMapEntry(skeleton, {
      fragment: 'interaction-skills/dropdowns.md',
      summary: 'Some new summary',
    })
    expect(out).toContain('`interaction-skills/dropdowns.md` — Dropdowns')
    expect(out).not.toContain('Some new summary')
  })

  it('throws when the target section is missing', () => {
    const noBench = skeleton.replace('### Benchmarks\n', '')
    expect(() => upsertTopicMapEntry(noBench, { fragment: 'benchmarks/x.md', summary: 'b' }))
      .toThrow(expect.objectContaining({ code: 'TOPIC_MAP_SECTION_MISSING' }))
  })
})

describe('updateTopicMapPathForGrowth', () => {
  it('rewrites the path token only, preserving summary', () => {
    const out = updateTopicMapPathForGrowth(skeleton, {
      oldFragment: 'interaction-skills/dropdowns.md',
      newFragment: 'interaction-skills/dropdowns/',
    })
    expect(out).toContain('- `interaction-skills/dropdowns/` — Dropdowns')
    expect(out).not.toContain('interaction-skills/dropdowns.md')
  })
})
