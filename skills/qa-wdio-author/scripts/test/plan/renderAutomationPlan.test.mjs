import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import { dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { ENV_URLS } from '../../lib/cli/envMap.mjs'
import { renderAutomationPlan } from '../../lib/plan/renderAutomationPlan.mjs'
import { loadContractFixture } from '../contract/loadFixture.mjs'

const GUIDS = Object.freeze([
  '0123456789ABCDEF0123456789ABCDEF',
  'AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA',
  'BBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBB',
  'CCCCCCCCCCCCCCCCCCCCCCCCCCCCCCCC',
  'DDDDDDDDDDDDDDDDDDDDDDDDDDDDDDDD',
])

const HEADINGS = Object.freeze([
  'Environment',
  'Selected cases',
  'Bindings',
  'Declared changes',
  'Spec paths',
  'Config path',
  'Local command',
  'PR / CI identity',
  'Out of scope',
])

const TC_CONTRACT = loadContractFixture('tc-shape')
const PROSE_CONTRACT = loadContractFixture('prose-shape')
const SIX_CONTRACT = loadContractFixture('v2-six-case')
const SKILL_ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..', '..')
const SIX_EVIDENCE = resolve(
  SKILL_ROOT,
  '../../docs/evidence/qa-wdio-author-actionable-plans/s4/bcin-9016-plan.md',
)

const TC_INPUT = Object.freeze({
  contract: TC_CONTRACT,
  parsed: { feature: 'BCIN-9122' },
  task: {
    env: 'pq2sm',
    env_url: ENV_URLS.pq2sm,
    automation_user: 'tqmsuser',
  },
})

const PROSE_INPUT = Object.freeze({
  contract: PROSE_CONTRACT,
  parsed: { feature: 'FEAT-SYN' },
  task: {
    env: 'pq2sm',
    env_url: ENV_URLS.pq2sm,
    automation_user: 'tqmsuser',
  },
})

const SIX_INPUT = Object.freeze({
  contract: SIX_CONTRACT,
  parsed: { feature: 'BCIN-9016' },
  task: {
    env: 'pq2sm',
    env_url: ENV_URLS.pq2sm,
    automation_user: 'tqmsuser',
  },
})

const headingNames = (markdown) =>
  [...markdown.matchAll(/^## (.+)$/gm)].map((match) => match[1])

describe('renderAutomationPlan headings', () => {
  it('emits generic headings in stable order', () => {
    const found = headingNames(renderAutomationPlan(TC_INPUT))
    const normalized = found.map((heading) => HEADINGS.find((name) => heading.includes(name)))
    expect(normalized).toEqual(HEADINGS)
  })

  it('titles the feature without Tracer and awaits --approve-plan on the contract digest', () => {
    const markdown = renderAutomationPlan(TC_INPUT)
    expect(markdown).toMatch(/^# Automation plan — BCIN-9122$/m)
    expect(markdown).not.toMatch(/Tracer/)
    expect(markdown).toContain('Feature: `BCIN-9122`')
    expect(markdown).toContain('Suite slug: `report-sql-view`')
    expect(markdown).toContain('Mode: `refactor`')
    expect(markdown).toContain('Status: awaiting `--approve-plan`')
    expect(markdown).toContain(
      '`--approve-plan` attests the **canonical contract digest**, not these markdown bytes.',
    )
  })
})

describe('renderAutomationPlan tc-shape projection', () => {
  const markdown = renderAutomationPlan(TC_INPUT)

  it('names the SQL View spec, config, case, and primary user, with bindings none', () => {
    expect(markdown).toContain('TC81200_1')
    expect(markdown).toContain(
      'tests/wdio/specs/regression/reportEditor/reportSqlView/ReportEditor_sqlView_1.spec.js',
    )
    expect(markdown).toContain('reportSqlView.config.xml')
    expect(markdown).toContain('`tqmsuser`')
    expect(markdown).toContain('pq2sm')
    expect(markdown).toContain(ENV_URLS.pq2sm)
    expect(markdown).toMatch(/\*\*none\*\*/)
  })

  it('projects selected cases as id, purpose, objects, spec_path', () => {
    const section = markdown.split('## Selected cases')[1].split('## Bindings')[0]
    expect(section).toContain('| id | purpose | objects | spec_path |')
    expect(section).toContain('TC81200_1')
    expect(section).toContain(
      'Library-Report [consumption]: keep report SQL View coverage. Oracle: SQL View result. Sentinel: SQL View rows persist.',
    )
    expect(section).toContain('SQL View report')
  })

  it('renders none when a case has no named objects', () => {
    const contract = {
      ...TC_CONTRACT,
      selected_cases: TC_CONTRACT.selected_cases.map((item) => ({ ...item, objects: [] })),
    }
    const section = renderAutomationPlan({ ...TC_INPUT, contract })
      .split('## Selected cases')[1]
      .split('## Bindings')[0]
    expect(section).toMatch(/\| none \|/)
  })

  it('does not contain item-description, BCED, or Home/Folder bind checklist copy', () => {
    expect(markdown).not.toMatch(/item-description/i)
    expect(markdown).not.toMatch(/ItemInfo/)
    expect(markdown).not.toMatch(/itemInfoDescription/)
    expect(markdown).not.toMatch(/BCED/)
    expect(markdown).not.toContain('homeDashboard')
    expect(markdown).not.toContain('homeReport')
    expect(markdown).not.toContain('folderDocument')
    expect(markdown).not.toContain('folderReport')
    expect(markdown).not.toMatch(/Home\/Folder/)
    expect(markdown).not.toContain('Visibility checklist')
  })
})

describe('renderAutomationPlan prose-shape projection', () => {
  it('lists fixture binding keys and kinds only', () => {
    const markdown = renderAutomationPlan(PROSE_INPUT)
    expect(markdown).toContain('`targetFolder`')
    expect(markdown).toContain('`folderPath`')
    expect(markdown).toContain('`object_id_name`')
    expect(markdown).toContain('`string_array`')
    expect(markdown).toContain('TC90001_1')
    expect(markdown).toContain('add folder-filter suite')
    expect(markdown).toContain('target-folder')
    expect(markdown).not.toContain('target folder, folder path')
    expect(markdown).toContain('FolderFilter.config.xml')
    expect(markdown).toContain('tests/wdio/specs/regression/filters/objects.js')
    expect(markdown).not.toMatch(/\*\*none\*\*/)
  })
})

describe('renderAutomationPlan Skips', () => {
  const skips = Object.freeze([{
    change_id: 'PR-13466',
    surface: 'iServer',
    reason: 'iServer is not Library; qa-wdio-author authors Library WDIO only',
  }])

  it('places ## Skips after Selected cases and omits the heading when empty', () => {
    const withSkips = renderAutomationPlan({ ...TC_INPUT, skips })
    const names = headingNames(withSkips)
    expect(names.indexOf('Skips')).toBe(names.indexOf('Selected cases') + 1)
    expect(withSkips).toContain(
      '`PR-13466` `iServer`: iServer is not Library; qa-wdio-author authors Library WDIO only',
    )
    expect(headingNames(renderAutomationPlan(TC_INPUT))).not.toContain('Skips')
  })
})

describe('renderAutomationPlan page-object reuse', () => {
  it('renders the reviewed owner decision beside its canonical step ref', () => {
    const markdown = renderAutomationPlan({
      ...TC_INPUT,
      reuseEvidence: {
        sourceRevision: 'a'.repeat(40),
        operations: [{
          id: 'open-filter',
          caseStepRefs: ['TC81200_1#1'],
          decision: 'extend_existing',
          ownerPath: 'tests/wdio/pageObjects/report/reportFilter/ReportFilter.js',
          method: 'openExpressionByIndex',
          minimalChange: 'Add click-only behavior to the existing owner',
          newSurfaceReason: '',
          behavior: 'Open the expression',
          searches: ['rg -n openExpression tests/wdio/specs'],
          similarSpecs: [{ path: 'tests/wdio/specs/example.spec.js', line: 42 }],
          candidates: [{
            path: 'tests/wdio/pageObjects/report/reportFilter/ReportFilter.js',
            method: 'getExpressionByIndex',
            sourceSha256: 'b'.repeat(64),
            compatibility: 'Same panel owner; needs click-only behavior',
          }],
        }],
      },
    })
    const section = markdown.split('## Page-object reuse')[1].split('## Declared changes')[0]
    expect(section).toContain('`TC81200_1#1`')
    expect(section).toContain('`extend_existing`')
    expect(section).toContain('ReportFilter.js')
    expect(section).toContain('openExpressionByIndex')
    expect(section).toContain('a'.repeat(40))
    expect(section).toContain('rg -n openExpression')
    expect(section).toContain('example.spec.js:42')
    expect(section).toContain('b'.repeat(64))
    expect(section).toContain('Same panel owner')
    expect(markdown).toContain('canonical contract and page-object reuse digests')
  })
})

describe('renderAutomationPlan secrets and identity', () => {
  it('never emits GUIDs, password values, or a Jenkins hostname', () => {
    const markdown = renderAutomationPlan(TC_INPUT)
    for (const guid of GUIDS) {
      expect(markdown).not.toContain(guid)
    }
    expect(markdown).not.toMatch(/password/i)
    expect(markdown).not.toMatch(/users\.json/)
    expect(markdown).not.toMatch(/LibraryWeb_/)
    expect(markdown).not.toMatch(/labs\.microstrategy\.com/)
    expect(markdown).not.toMatch(/tec-l-/)
  })

  it('identifies local command by config basename and case ids', () => {
    const markdown = renderAutomationPlan(TC_INPUT)
    const section = markdown.split('## Local command')[1].split('## PR / CI identity')[0]
    expect(section).toContain('reportSqlView.config.xml')
    expect(section).toContain('TC81200_1')
    expect(section).not.toContain('tests/wdio/specs/regression/config')
  })

  it('identifies PR/CI by repo, base, head, title, and config_file', () => {
    const markdown = renderAutomationPlan(TC_INPUT)
    const section = markdown.split('## PR / CI identity')[1].split('## Out of scope')[0]
    expect(section).toContain('mstr-kiai/web-dossier')
    expect(section).toContain('m2021')
    expect(section).toContain('codex/bcin-9122-report-sql-view')
    expect(section).toContain('BCIN-9122; keep report SQL View coverage')
    expect(section).toContain('reportSqlView.config.xml')
    expect(section).not.toContain('Jenkinsfile')
  })

  it('states that the skill does not create objects or users', () => {
    const markdown = renderAutomationPlan(TC_INPUT)
    expect(markdown).toMatch(/does not create objects or users/)
  })
})

describe('renderAutomationPlan v1 stays summary-only', () => {
  it('does not emit procedure sections or a coverage table', () => {
    const markdown = renderAutomationPlan(TC_INPUT)
    expect(markdown).toContain('| id | purpose | objects | spec_path |')
    expect(markdown).not.toContain('## Coverage reconciliation')
    expect(markdown).not.toMatch(/^### /m)
    expect(markdown).not.toContain('Action:')
    expect(markdown).not.toContain('Oracle references')
  })
})

describe('renderAutomationPlan v2 six-case projection', () => {
  const markdown = renderAutomationPlan(SIX_INPUT)

  it('keeps the compact index and adds one section per selected case', () => {
    expect(markdown).toContain('| id | purpose | objects | spec_path |')
    expect(markdown).toContain('`BCIN-9016_01`')
    expect(markdown).toContain('NormalReport1')
    expect(markdown).toContain('AttributePageBy7')
    expect(markdown).toContain('SubsetReportFromTimeProductRegionCube')
    expect(markdown).toContain(
      'tests/wdio/specs/regression/reportEditor/ReportExecution.spec.js',
    )
    for (const item of SIX_CONTRACT.selected_cases) {
      expect(markdown).toContain(`### \`${item.id}\` — ${item.purpose}`)
    }
  })

  it('renders every action, expected, mode, cleanup, oracle, and disposition', () => {
    for (const item of SIX_CONTRACT.selected_cases) {
      for (const mode of item.modes) expect(markdown).toContain(`\`${mode}\``)
      for (const objectName of item.objects) expect(markdown).toContain(objectName)
      for (const pre of item.procedure.preconditions) expect(markdown).toContain(pre)
      for (const step of item.procedure.steps) {
        expect(markdown).toContain(step.action)
        expect(markdown).toContain(step.expected)
      }
      for (const cleanup of item.procedure.cleanup) expect(markdown).toContain(cleanup)
      for (const oracle of item.procedure.oracle_refs) expect(markdown).toContain(oracle)
    }
    expect(markdown).toContain('## Coverage reconciliation')
    expect(markdown).toContain('| requirement_id | disposition | case_ids | evidence_refs / rationale |')
    for (const row of SIX_CONTRACT.coverage_map) {
      expect(markdown).toContain(row.requirement_id)
      expect(markdown).toContain(row.disposition)
      for (const id of row.case_ids) expect(markdown).toContain(id)
      for (const ref of row.evidence_refs) expect(markdown).toContain(ref)
      if (row.rationale) expect(markdown).toContain(row.rationale)
    }
    expect(markdown).toContain('lower_level')
    expect(markdown).toContain('react-unit#zero-payload')
  })

  it('is deterministic and never emits GUIDs or password values', () => {
    expect(renderAutomationPlan(SIX_INPUT)).toBe(markdown)
    expect(markdown).not.toMatch(/password/i)
    for (const guid of GUIDS) expect(markdown).not.toContain(guid)
  })

  it('matches the committed s4 BCIN-9016 evidence bytes', () => {
    expect(readFileSync(SIX_EVIDENCE, 'utf8')).toBe(markdown)
  })
})
