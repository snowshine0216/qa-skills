// The open path when a before hook makes the open helper call (TC97485_18 shape): the hook's open
// is used, and its actions lead, unless the it block itself goes to its object by a URL it builds.
import { describe, it, expect } from 'vitest'
import { resolved, unresolved } from '../../../../../../../lib/qa-review/index.mjs'
import { programOf, resolveSpecFields } from '../../../../lib/adapters/wdio-jenkins/resolve/index.mjs'
import { SPEC_ROOT, fixtureFiles, fixtureSpecSources } from './fixtureSources.mjs'

const BASE = 'https://lib.example/MicroStrategyLibrary/'
const ENV = Object.freeze({
  baseUrl: resolved(BASE, 'console:L1'),
  ciUser: resolved('ci_user', 'console:L1'),
  password: unresolved('none', { secret: true }),
})
const H = 'tests/wdio/specs/regression/h.spec.js'
const TUTORIAL = 'B7CA92F04B9FAE8D941C3E9B7E0CD754'

const fieldsOf = (itBody) => {
  const text = "import * as reportConstants from '../../constants/report.js';\ndescribe('d', () => {\n" +
    "  const other = { id: '99DCD77DDE4C75E5E82C14B55C2998A5', name: 'Other', project: reportConstants.tutorialProject };\n" +
    '  beforeEach(async () => {\n    await libraryPage.editReportByUrl({ projectId: other.project.id, dossierId: other.id });\n' +
    '    await reportToolbar.switchToDesignMode();\n  });\n' +
    `  it('[TC1] t', async () => {\n${itBody}\n  });\n});\n`
  const sources = fixtureSpecSources({ ...fixtureFiles(), [H]: text })
  const program = programOf(sources, SPEC_ROOT)
  return resolveSpecFields({ program, specSources: sources, specPath: resolved(H, 'console:L1'), tcId: 'TC1', frames: [], env: ENV })
}

describe('openPath: an open helper call in a before hook', () => {
  it('opens the hook object (derived like an it-block open) and lists the hook actions first', () => {
    const out = fieldsOf('    await reportTOC.switchToFormatPanel();')
    expect(out.openUrl).toEqual({ value: `${BASE}app/${TUTORIAL}/99DCD77DDE4C75E5E82C14B55C2998A5/edit`, source: 'derived:baseUrl,project.guid,object.guid' })
    expect(out.object.guid).toEqual(resolved('99DCD77DDE4C75E5E82C14B55C2998A5', `spec:${H}@7989aecb:L3`))
    expect(out.actions.value).toEqual([
      'libraryPage.editReportByUrl({ projectId: other.project.id, dossierId: other.id })',
      'reportToolbar.switchToDesignMode()',
      'reportTOC.switchToFormatPanel()',
    ])
  })

  it('a URL the it block builds and navigates to wins over the hook open; the actions stay the it block', () => {
    const out = fieldsOf("    await browser.url(browser.options.baseUrl + 'app/' + reportConstants.UIReportProductWithPageBy.project.id + '/' + reportConstants.UIReportProductWithPageBy.id);")
    expect(out.openUrl.value).toBe(`${BASE}app/${TUTORIAL}/3BD964B01F4D3233EA24C095FC4B4EB1`)
    expect(out.object.guid.value).toBe('3BD964B01F4D3233EA24C095FC4B4EB1')
    expect(out.actions.value).toHaveLength(1)
  })
})
