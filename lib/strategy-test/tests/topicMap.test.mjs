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

### By cross-surface rule

- \`domain-skills/_shared/dashboard-preflight.md\` — Pre-flight dataset selection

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
    ['domain-skills/_shared/dashboard-preflight.md', 'By cross-surface rule'],
    ['domain-skills/_shared/selector-recipe.md', 'By cross-surface rule'],
    ['domain-skills/_shared/README.md', 'By cross-surface rule'],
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

  it('inserts a cross-surface entry under the new section', () => {
    const out = upsertTopicMapEntry(skeleton, {
      fragment: 'domain-skills/_shared/selector-recipe.md',
      summary: 'Selector 4-step recipe',
    })
    expect(out).toContain('- `domain-skills/_shared/selector-recipe.md` — Selector 4-step recipe')
    const sectionIdx = out.indexOf('### By cross-surface rule')
    const nextSectionIdx = out.indexOf('### By UI mechanic')
    const entryIdx = out.indexOf('selector-recipe.md` — Selector 4-step recipe')
    expect(entryIdx).toBeGreaterThan(sectionIdx)
    expect(entryIdx).toBeLessThan(nextSectionIdx)
  })

  it('matches a section header with a descriptive parenthetical suffix', () => {
    // Real-world SKILL.md headers carry context, e.g.
    //   "### By workflow (cross-surface — read the workflow FIRST, then its linked files)"
    // The matcher must accept these without requiring authors to strip the parentheticals.
    const skeletonWithDescriptiveHeaders = `# strategy-test

## Topic map

### By workflow (cross-surface — read the workflow FIRST, then its linked files)

- \`workflows/cost-recording.md\` — Cost recording workflow

### By surface (read the README when the scenario touches this surface)

- \`domain-skills/bi-web/README.md\` — BI Web surface

### By cross-surface rule

- \`domain-skills/_shared/dashboard-preflight.md\` — Pre-flight dataset selection

### By UI mechanic (read when a step hits it)

- \`interaction-skills/dropdowns.md\` — Dropdowns

### Benchmarks (read when wiring to the eval harness)

`
    const out = upsertTopicMapEntry(skeletonWithDescriptiveHeaders, {
      fragment: 'workflows/personal-views.md',
      summary: 'Personal View open lifecycle',
    })
    expect(out).toContain('- `workflows/personal-views.md` — Personal View open lifecycle')
    // The new entry must land inside the "By workflow" section, before "By surface"
    const workflowIdx = out.indexOf('### By workflow')
    const surfaceIdx = out.indexOf('### By surface')
    const entryIdx = out.indexOf('personal-views.md` — Personal View open lifecycle')
    expect(entryIdx).toBeGreaterThan(workflowIdx)
    expect(entryIdx).toBeLessThan(surfaceIdx)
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
