// The operator's jira-cli config (issue.fields.custom: name / key / schema.datatype), parsed by a pure YAML-subset
// reader, and read at the I/O edge from JIRA_CONFIG_FILE or ~/.config/.jira/.config.yml.
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { jiraFieldName, parseCustomFieldConfig, readCustomFieldConfig } from '../../lib/file/jiraConfig.mjs'

// The shape of a real jira-cli config (jira init): nested maps, `items:` under some schemas, quoted names.
const CONFIG = `auth_type: basic
board:
    id: 544
    name: All BI Board
epic:
    name: customfield_10011
installation: Cloud
issue:
    fields:
        custom:
            - name: Triaged
              key: customfield_10190
              schema:
                datatype: option
            - name: Fix Builds
              key: customfield_10300
              schema:
                datatype: array
                items: option
            - name: Regression
              key: customfield_10040
              schema:
                datatype: option
            - name: Build Number
              key: customfield_10044
              schema:
                datatype: string
            - name: '[CHART] Time in Status'
              key: customfield_10500
              schema:
                datatype: any
            - name: "Story Points"
              key: customfield_10016
              schema:
                datatype: number
            - name: Release
              key: customfield_10422
              schema:
                datatype: version
    types:
        - id: "1"
          name: Defect
login: bot@example.com
project:
    key: BCIN
server: https://example.atlassian.net
`

describe('parseCustomFieldConfig: issue.fields.custom entries only', () => {
  it('every entry with its name, key and datatype, in file order', () => {
    expect(parseCustomFieldConfig(CONFIG)).toEqual([
      { name: 'Triaged', key: 'customfield_10190', datatype: 'option' },
      { name: 'Fix Builds', key: 'customfield_10300', datatype: 'array' },
      { name: 'Regression', key: 'customfield_10040', datatype: 'option' },
      { name: 'Build Number', key: 'customfield_10044', datatype: 'string' },
      { name: '[CHART] Time in Status', key: 'customfield_10500', datatype: 'any' },
      { name: 'Story Points', key: 'customfield_10016', datatype: 'number' },
      { name: 'Release', key: 'customfield_10422', datatype: 'version' },
    ])
  })

  it('names and keys outside issue.fields.custom are ignored (board, epic, issue types)', () => {
    const names = parseCustomFieldConfig(CONFIG).map((f) => f.name)
    expect(names).not.toContain('All BI Board')
    expect(names).not.toContain('Defect')
  })

  it("an entry without a schema has datatype null; '' in a single-quoted name is one quote", () => {
    const text = "issue:\n  fields:\n    custom:\n      - name: 'Owner''s Pick'\n        key: customfield_1\n"
    expect(parseCustomFieldConfig(text)).toEqual([{ name: "Owner's Pick", key: 'customfield_1', datatype: null }])
  })

  it('no custom block: no entries', () => {
    expect(parseCustomFieldConfig('login: x\nissue:\n  types: []\n')).toEqual([])
    expect(parseCustomFieldConfig('')).toEqual([])
  })
})

describe('jiraFieldName: the --custom name jira-cli matches (name trimmed, lower-cased, spaces hyphenated)', () => {
  it.each([['Build Number', 'build-number'], ['Regression', 'regression'], [' Release ', 'release']])('%s → %s', (name, expected) => {
    expect(jiraFieldName(name)).toBe(expected)
  })
})

describe('readCustomFieldConfig', () => {
  let dir
  beforeEach(() => { dir = mkdtempSync(join(tmpdir(), 'ar-jira-config-')) })
  afterEach(() => rmSync(dir, { recursive: true, force: true }))

  it('reads ~/.config/.jira/.config.yml under HOME', async () => {
    mkdirSync(join(dir, '.config', '.jira'), { recursive: true })
    writeFileSync(join(dir, '.config', '.jira', '.config.yml'), CONFIG)
    const out = await readCustomFieldConfig({ HOME: dir })
    expect(out.ok).toBe(true)
    expect(out.fields).toHaveLength(7)
  })

  it('JIRA_CONFIG_FILE wins over HOME', async () => {
    writeFileSync(join(dir, 'jira.yml'), CONFIG)
    expect((await readCustomFieldConfig({ HOME: join(dir, 'nowhere'), JIRA_CONFIG_FILE: join(dir, 'jira.yml') })).ok).toBe(true)
  })

  it('a missing config is not ok and names the path', async () => {
    const out = await readCustomFieldConfig({ HOME: dir })
    expect(out).toEqual({ ok: false, reason: `jira-cli config not readable: ${join(dir, '.config', '.jira', '.config.yml')}` })
  })
})
