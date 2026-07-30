// Stage 3 checks 3.3 and 3.4, plus the confluence and raw-diff halves of the
// same prompt file. These are prompt-snapshot tests in the narrow sense: they
// assert the MANDATES a phase-1 evidence agent is given, because the mandate is
// the fix. The 2026-07-28 pilot found the real change set by the agent's own
// initiative, and an initiative is not something a later run inherits.
import { mkdtempSync, mkdirSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { buildPhase1ArtifactRequirements } from '../../lib/promptDrafting/phase1ArtifactRequirements.mjs'
import { buildPhase1Request } from '../../lib/promptDrafting/phase1RequestBuilders.mjs'
import { readLinkedKeys } from '../../lib/evidence/linkedKeySetIO.mjs'
import { TEXT_RENDER_SIGNATURE } from '../../lib/evidence/confluenceRenderContract.mjs'

const FEATURE = 'BCIN-8194'
const RUN_DIR = '/runs/BCIN-8194/r1'

// Check 3.3's fixture: 4 child stories and 2 linked defects.
const RELATED = `# Related Issues: ${FEATURE}

## Linked Key Inventory

| relation | key | type | status |
| --- | --- | --- | --- |
| child | BCIN-7815 | Story | To Do |
| child | BCDS-3814 | Story | In Progress |
| child | BCDA-10608 | Story | To Do |
| child | BCIN-9107 | Story | In Progress |
| linked_customer_defect | BCIN-9138 | Defect | Open |
| linked_internal_defect | DE-44120 | Defect | Open |
`

const github = (linkedKeys) =>
  buildPhase1ArtifactRequirements('github', FEATURE, RUN_DIR, false, false, { linkedKeys })

describe('check 3.3 — the github prompt names every key in its search clause', () => {
  let runDir

  beforeEach(() => {
    runDir = mkdtempSync(join(tmpdir(), 'qpo-keys-'))
    mkdirSync(join(runDir, 'context'), { recursive: true })
    writeFileSync(join(runDir, 'context', `jira_related_issues_${FEATURE}.md`), RELATED, 'utf8')
  })

  afterEach(() => rmSync(runDir, { recursive: true, force: true }))

  it('resolves 7 keys from the artifact — the feature plus six', async () => {
    const keys = await readLinkedKeys({ featureId: FEATURE, runDir })
    expect(keys).toHaveLength(7)
  })

  it('names all 7 in the rendered prompt', async () => {
    const keys = await readLinkedKeys({ featureId: FEATURE, runDir })
    const prompt = github(keys)
    for (const key of keys) expect(prompt).toContain(`"${key}"`)
  })

  it('names them in the prompt the dispatcher actually builds, not only the fragment', async () => {
    const keys = await readLinkedKeys({ featureId: FEATURE, runDir })
    const request = buildPhase1Request('github', FEATURE, runDir, {}, {}, { linkedKeys: keys })
    const text = JSON.stringify(request)
    for (const key of keys) expect(text).toContain(key)
  })

  it('mandates the whole key set, not just child defects', () => {
    const prompt = github([FEATURE])
    expect(prompt).toMatch(/every child issue \(stories as well as defects/)
    expect(prompt).toMatch(/every subtask, the whole parent chain/)
    expect(prompt).toMatch(/every linked customer and internal defect/)
  })

  it('tells the agent to read the key set from the file, not from memory', () => {
    expect(github([FEATURE])).toMatch(/Read it from the FILE; do not reconstruct it from what you remember/)
  })

  it('requires a Keys Searched table with a row for every key, including zero-match keys', () => {
    const prompt = github([FEATURE])
    expect(prompt).toContain('## Keys Searched')
    expect(prompt).toContain('| key | relation | searched | matches | source |')
    expect(prompt).toMatch(/including the ones that matched nothing/)
  })

  it('degrades to the feature key alone when the artifact is absent, and says so in the list', async () => {
    const empty = mkdtempSync(join(tmpdir(), 'qpo-nokeys-'))
    const keys = await readLinkedKeys({ featureId: FEATURE, runDir: empty })
    rmSync(empty, { recursive: true, force: true })
    expect(keys).toEqual([FEATURE])
    expect(github(keys)).toContain(`"${FEATURE}"`)
  })
})

describe('check 3.4 — the github prompt mandates comment harvesting', () => {
  const prompt = github([FEATURE])

  it('names the Jira comment stream as a search surface', () => {
    expect(prompt).toMatch(/Harvest the Jira COMMENT STREAM as a first-class search surface/)
  })

  it('covers the comments of every linked key, not only the feature', () => {
    expect(prompt).toMatch(/the feature's comments AND the comments of every linked key/)
  })

  it('says what to extract and where it goes', () => {
    expect(prompt).toMatch(/pull-request URL, commit URL, and `repo#number` reference/)
    expect(prompt).toMatch(/merge them into the change set/)
    expect(prompt).toContain('source = jira_comment')
  })

  it('keeps the key-link rule — a harvested change still has to earn its row', () => {
    expect(prompt).toMatch(/still has to EARN its traceability row/)
    expect(prompt).toMatch(/must not be given a row/)
  })
})

describe('step 5 — the github prompt requires raw diffs', () => {
  const prompt = github([FEATURE])

  it('names the capture directory and the per-change patch file', () => {
    expect(prompt).toContain(`${RUN_DIR}/context/github_raw_diff_${FEATURE}/`)
    expect(prompt).toContain('<change_id>.patch')
  })

  it('gives the concrete capture commands', () => {
    expect(prompt).toContain('gh pr diff <number> --patch')
    expect(prompt).toContain('gh api repos/<owner>/<repo>/commits/<sha>')
  })

  it('forbids truncation in as many words', () => {
    expect(prompt).toContain('NOTHING IS EVER TRUNCATED')
    expect(prompt).toMatch(/do not write "… \(truncated\)"/)
  })

  it('states the split rules in the plan\'s order of preference', () => {
    expect(prompt).toContain('2 MB is SPLIT, never cropped')
    expect(prompt).toMatch(/Cut at `diff --git` file boundaries/)
    expect(prompt).toMatch(/cut at `@@` hunk boundaries instead and mark those parts `split: hunk_boundary, appliable: false`/)
    expect(prompt).toMatch(/written WHOLE and over the threshold, marked `split: none, oversize: true`/)
  })

  it('requires the index and the change -> patch -> row mapping', () => {
    expect(prompt).toContain('index.md')
    expect(prompt).toContain('| change_id | source | file | part | parts | bytes | total_bytes | split | appliable | oversize | traceability_row |')
    expect(prompt).toMatch(/Every `change_id` in the traceability table MUST appear here/)
  })

  it('requires the index even on an empty search, because it is a declared output', () => {
    expect(prompt).toMatch(/_no raw diffs captured_/)
    expect(prompt).toMatch(/still write ALL FOUR artifacts/)
  })
})

describe('step 2 — the confluence prompt carries the fetch protocol', () => {
  const prompt = buildPhase1ArtifactRequirements('confluence', FEATURE, RUN_DIR, false)

  it('leads with the protocol, before the artifact list', () => {
    expect(prompt.indexOf('Fetch protocol')).toBeLessThan(prompt.indexOf('Required artifacts'))
  })

  it('mandates --format markdown and quotes the render signature', () => {
    expect(prompt).toContain('--format markdown')
    expect(prompt).toContain(TEXT_RENDER_SIGNATURE.source)
  })

  it('still requires both artifacts', () => {
    expect(prompt).toContain(`confluence_design_${FEATURE}.md`)
    expect(prompt).toContain(`design_contracts_${FEATURE}.md`)
  })
})

describe('step 3 — the jira prompt mandates the inventory the github leg reads', () => {
  const prompt = buildPhase1ArtifactRequirements('jira', FEATURE, RUN_DIR, false)

  it('requires the Linked Key Inventory table with a key column', () => {
    expect(prompt).toContain('## Linked Key Inventory')
    expect(prompt).toContain('| relation | key | type | status |')
    expect(prompt).toMatch(/headed exactly `key`/)
  })

  it('requires child stories and the whole parent chain', () => {
    expect(prompt).toMatch(/Include child STORIES, not only child defects/)
    expect(prompt).toMatch(/Include the WHOLE parent chain/)
  })

  it('says why: a key left out is a key nothing searches for', () => {
    expect(prompt).toMatch(/a key you leave out of it is a key nothing will ever search for/)
  })

  it('produces an inventory this run\'s own extractor can read back', async () => {
    const runDir = mkdtempSync(join(tmpdir(), 'qpo-roundtrip-'))
    mkdirSync(join(runDir, 'context'), { recursive: true })
    // The literal example rows out of the prompt, written as the artifact.
    writeFileSync(join(runDir, 'context', `jira_related_issues_${FEATURE}.md`), `## Linked Key Inventory

| relation | key | type | status |
| --- | --- | --- | --- |
| parent | PRD-208 | Feature | In Progress |
| child | ABC-1234 | Story | To Do |
| subtask | ABC-1235 | Task | To Do |
| linked_customer_defect | ABC-9138 | Defect | Open |
| linked_internal_defect | DE-44120 | Defect | Open |
`, 'utf8')
    const keys = await readLinkedKeys({ featureId: FEATURE, runDir })
    rmSync(runDir, { recursive: true, force: true })
    expect(keys).toEqual([FEATURE, 'PRD-208', 'ABC-1234', 'ABC-1235', 'ABC-9138', 'DE-44120'])
  })
})

describe('backward compatibility of the dispatcher signature', () => {
  it('still works with no options argument at all', () => {
    expect(() => buildPhase1ArtifactRequirements('github', FEATURE, RUN_DIR, false)).not.toThrow()
    expect(buildPhase1ArtifactRequirements('github', FEATURE, RUN_DIR, false)).toContain(`"${FEATURE}"`)
  })

  it('leaves the other families untouched by the options argument', () => {
    const withOpts = buildPhase1ArtifactRequirements('figma', FEATURE, RUN_DIR, false, false, { linkedKeys: ['X-1'] })
    const without = buildPhase1ArtifactRequirements('figma', FEATURE, RUN_DIR, false, false)
    expect(withOpts).toBe(without)
  })
})
