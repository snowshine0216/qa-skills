import { describe, expect, it } from 'vitest'
import { buildPrompt } from './fixture.mjs'

describe('Scenario 2 evidence and cleanup contract', () => {
  it('requires real surface identity and binds every new target page', () => {
    const prompt = buildPrompt()
    ;['verify the checkpoint surface identity before every screenshot',
      'A screenshot file existing does not prove checkpoint success',
      'Never save Library Home or the previous surface under a later checkpoint filename',
      'After every new tab or page appears', 'identify the correct target page by its expected URL or visible object title',
      'bring that target page to front', 'set its viewport to 1920x1080', 'take a fresh snapshot on that target page',
      'Never capture a checkpoint from the wrong tab or page'].forEach(text => expect(prompt).toContain(text))
  })

  it('routes unavailable surfaces and all failures to mandatory cleanup', () => {
    const prompt = buildPrompt()
    ;['60-second timeout safety limit', 'do not manufacture its remaining screenshots',
      'record `BLOCKED: <stage>: <reason>`', 'jump directly to `## MANDATORY CLEANUP`',
      'Never stop, return, or report before running mandatory cleanup'].forEach(text => expect(prompt).toContain(text))
    expect(prompt).not.toContain('maximum 10 attempts with 500 ms waits')
  })

  it('captures through page screenshot and repairs viewport for all 25 checkpoints', () => {
    const prompt = buildPrompt()
    ;['run-code', 'page.screenshot', 'verify every captured PNG is exactly 1920x1080']
      .forEach(text => expect(prompt).toContain(text))
    expect(prompt).not.toContain(' screenshot --filename=')
    const commands = prompt.split('\n').filter(line => line.includes('run-code "async page') && line.includes('page.screenshot'))
    expect(commands).toHaveLength(25)
    commands.forEach(command => {
      const resize = command.indexOf('await page.setViewportSize({ width: 1920, height: 1080 })')
      const readback = command.indexOf('page.viewportSize()')
      expect(resize).toBeGreaterThan(-1)
      expect(readback).toBeGreaterThan(resize)
      expect(command.indexOf('await page.screenshot')).toBeGreaterThan(readback)
    })
  })

  it('rejects non-canonical, missing, and byte-identical evidence', () => {
    const prompt = buildPrompt()
    ;['captured PNG basenames against the supplied canonical checkpoint names', 'no missing or unexpected basenames',
      'Never create a PNG with a non-canonical basename', 'BLOCKED dependent chain',
      'byte-identical screenshots are an evidence error', 'reopen the real target surface and recapture or record a blocker',
      '01-library-home.png, 13-library-returned.png, and 25-library-final.png'].forEach(text => expect(prompt).toContain(text))
  })

  it('requires surface evidence rather than file count before completion', () => {
    const prompt = buildPrompt()
    ;['File count alone is not artifact verification', 'real target-surface evidence or an explicit blocker',
      'Do not report `BROWSER_RUN_COMPLETE` merely because 25 files exist'].forEach(text => expect(prompt).toContain(text))
  })

  it('writes structured output and closes the named session before reporting', () => {
    const prompt = buildPrompt()
    ;['extracted-output.json', 'dashboardAuthoring', 'reportAuthoring', 'reportResult',
      'libraryBlades', 'libraryToolbar'].forEach(text => expect(prompt).toContain(text))
    const cleanup = prompt.indexOf('## MANDATORY CLEANUP')
    const close = prompt.indexOf('playwright-cli -s="locale-s2-zh-cn" close', cleanup)
    const report = prompt.lastIndexOf('BROWSER_RUN_COMPLETE')
    expect(close).toBeGreaterThan(cleanup)
    expect(report).toBeGreaterThan(close)
  })

  it('does not claim a Library-home return on a blocked or unfinished path', () => {
    const prompt = buildPrompt()
    const cleanup = prompt.slice(prompt.lastIndexOf('## MANDATORY CLEANUP'))
    expect(cleanup.split('\n')).not.toContain('  "returnedToLibraryHome": true')
    expect(cleanup).toContain('"returnedToLibraryHome": false')
    expect(cleanup).toContain('Set `returnedToLibraryHome` to true only after observing real Library Home content')
    expect(cleanup).toContain('set it to false for BLOCKED or unfinished runs')
    expect(cleanup).toContain('"blockers"')
  })
})
