import { describe, expect, it } from 'vitest'
import { buildPrompt } from './fixture.mjs'

describe('Scenario 1 browser evidence and cleanup contract', () => {
  it('uses exact committed Global Search for the configured dashboard', () => {
    const section = buildPrompt().slice(buildPrompt().indexOf('### STEP 3'), buildPrompt().indexOf('### STEP 4'))
    const direct = section.indexOf('snapshot')
    const search = section.indexOf('fill <ref-for-home-global-search-combobox> "Test Dashboard"')
    const open = section.indexOf('goto "<exact matched dashboard URL>"')
    ;['press <ref-for-home-global-search-combobox> Enter', 'eval "el => el.href" <ref-for-exact-dashboard-link>',
      'up to 10 attempts', 'loading spinner is absent', 'full Global Search results are visible',
      'title exactly equals "Test Dashboard"', 'configured object ID "DASH123"', 'report the run as blocked',
      'Do not open a similarly named or partial match'].forEach(text => expect(section).toContain(text))
    expect(search).toBeGreaterThan(direct)
    expect(open).toBeGreaterThan(search)
  })

  it('captures OOTB UI strings and ignores user-defined strings', () => {
    const prompt = buildPrompt()
    ;['pageHeading', 'sidebarButton', 'viewedLabel', 'dialogTitle', 'applyButton', 'availableLabel',
      'filterPanelTitle', 'filterQualifier', 'repromptButton', 'user-defined'].forEach(text => expect(prompt).toContain(text))
  })

  it('opens and verifies the real filter panel before capture', () => {
    const prompt = buildPrompt()
    const section = prompt.slice(prompt.indexOf('### STEP 6'), prompt.indexOf('### STEP 7'))
    const open = section.indexOf('click <ref-for-filters-bar>')
    const capture = section.indexOf('04-result-full.png')
    ;['If the Filter panel is closed', 'Whether it was already open or you just opened it',
      'Filter panel title and its qualifier/date content are visible', 'up to 10 attempts',
      'await page.waitForTimeout(1000)', 'report the run as blocked'].forEach(text => expect(section).toContain(text))
    expect(open).toBeGreaterThan(-1)
    expect(capture).toBeGreaterThan(open)
  })

  it('uses bounded non-loading initial and reprompt readiness gates', () => {
    const prompt = buildPrompt()
    const sections = [
      prompt.slice(prompt.indexOf('### INITIAL RESULT READINESS'), prompt.indexOf('### STEP 6')),
      prompt.slice(prompt.indexOf('### REPROMPT RESULT READINESS'), prompt.indexOf('After the dashboard reloads')),
    ]
    for (const section of sections) {
      ;['up to 10 attempts', 'loading spinner is absent', 'first non-empty data row', 'Re-Prompt button',
        'report the run as blocked'].forEach(text => expect(section).toContain(text))
    }
    expect(sections[0]).toContain('Do not enter STEP 6')
    expect(sections[1]).toContain('Do not take 07-reprompt-result.png')
  })

  it('uses exact full Global Search for D02', () => {
    const prompt = buildPrompt()
    const section = prompt.slice(prompt.indexOf('### STEP 8'), prompt.lastIndexOf('### MANDATORY CLEANUP'))
    ;['fill <ref-for-home-global-search-combobox> "D02_ServerMessage_Unpublish"',
      'press <ref-for-home-global-search-combobox> Enter', 'full Global Search results are visible',
      'title exactly equals "D02_ServerMessage_Unpublish"', '9749EEC68E414F5D2E9FC591B10F3323',
      'eval "el => el.href" <ref-for-exact-D02-link>', 'report the run as blocked'].forEach(text => expect(section).toContain(text))
  })

  it('routes search, readiness, calendar, and any failure through mandatory cleanup', () => {
    const prompt = buildPrompt()
    const blocks = [
      prompt.slice(prompt.indexOf('### STEP 3'), prompt.indexOf('### STEP 4')),
      prompt.slice(prompt.indexOf('### STEP 5'), prompt.indexOf('### INITIAL RESULT READINESS')),
      prompt.slice(prompt.indexOf('### INITIAL RESULT READINESS'), prompt.indexOf('### STEP 6')),
    ]
    blocks.forEach(block => expect(block).toContain('jump directly to `### MANDATORY CLEANUP`'))
    ;['record `BLOCKED: <stage>: <reason>`', 'Never stop, return, or report before running mandatory cleanup']
      .forEach(text => expect(prompt).toContain(text))
    expect(prompt).not.toMatch(/report the run as blocked and stop/i)
  })

  it('closes only the named session before its final report', () => {
    const prompt = buildPrompt()
    const cleanup = prompt.indexOf('### MANDATORY CLEANUP')
    const close = prompt.indexOf('playwright-cli -s=locale-s1-nl-be close', cleanup)
    const report = prompt.indexOf('BROWSER_RUN_COMPLETE', cleanup)
    expect(close).toBeGreaterThan(cleanup)
    expect(report).toBeGreaterThan(close)
    expect(prompt).not.toContain('close-all')
    expect(prompt).not.toContain('close --all')
    expect(prompt).toContain('extracted-output.json')
    expect(prompt).not.toContain('agent-browser')
  })

  it('does not claim reprompt completion on a blocked or unfinished path', () => {
    const prompt = buildPrompt()
    const cleanup = prompt.slice(prompt.lastIndexOf('### MANDATORY CLEANUP'))
    expect(cleanup).not.toContain('"repromptCompleted": true,')
    expect(cleanup).toContain('"repromptCompleted": false')
    expect(cleanup).toContain('Set `repromptCompleted` to true only after observing the reprompt result')
    expect(cleanup).toContain('set it to false for BLOCKED or unfinished runs')
    expect(cleanup).toContain('"blockers"')
  })
})
