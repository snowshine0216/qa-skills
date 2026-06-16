import { describe, it, expect } from 'vitest'
import { buildArgs } from '../lib/agentBrowser.mjs'

describe('buildArgs', () => {
  it('open uses the resolved url value', () => {
    expect(buildArgs({ action: 'open', value: 'https://lib.example.com' }, 'https://lib.example.com'))
      .toEqual(['open', 'https://lib.example.com'])
  })

  it('open appends --headed when the headed option is set', () => {
    expect(buildArgs({ action: 'open', value: 'https://lib.example.com' }, 'https://lib.example.com', undefined, { headed: true }))
      .toEqual(['open', 'https://lib.example.com', '--headed'])
  })

  it('open stays bare when headed is false', () => {
    expect(buildArgs({ action: 'open', value: 'https://lib.example.com' }, 'https://lib.example.com', undefined, { headed: false }))
      .toEqual(['open', 'https://lib.example.com'])
  })

  it('click by role+name uses find', () => {
    expect(buildArgs({ action: 'click', target: { role: 'button', name: 'Create New' } }))
      .toEqual(['find', 'role', 'button', 'click', '--name', 'Create New'])
  })

  it('click by text uses find text', () => {
    expect(buildArgs({ action: 'click', target: { text: 'Sign In' } }))
      .toEqual(['find', 'text', 'Sign In', 'click'])
  })

  it('fill by label uses find label with the resolved value', () => {
    expect(buildArgs({ action: 'fill', target: { label: 'Email' }, value: '$X' }, 'user@test.com'))
      .toEqual(['find', 'label', 'Email', 'fill', 'user@test.com'])
  })

  it('fill by css uses the bare selector form', () => {
    expect(buildArgs({ action: 'fill', target: { css: '#email' }, value: '$X' }, 'user@test.com'))
      .toEqual(['fill', '#email', 'user@test.com'])
  })

  it('wait maps text/url/load/fn variants', () => {
    expect(buildArgs({ action: 'wait', wait: { text: 'Success' } })).toEqual(['wait', '--text', 'Success'])
    expect(buildArgs({ action: 'wait', wait: { url: '**/app' } })).toEqual(['wait', '--url', '**/app'])
    expect(buildArgs({ action: 'wait', wait: { load: 'networkidle' } })).toEqual(['wait', '--load', 'networkidle'])
    expect(buildArgs({ action: 'wait', wait: { fn: 'window.ready === true' } })).toEqual(['wait', '--fn', 'window.ready === true'])
  })

  it('screenshot uses the resolved path', () => {
    expect(buildArgs({ action: 'screenshot' }, null, '/tmp/run/p1-10.png'))
      .toEqual(['screenshot', '/tmp/run/p1-10.png'])
  })

  it('press uses the key value', () => {
    expect(buildArgs({ action: 'press', value: 'Enter' }, 'Enter')).toEqual(['press', 'Enter'])
  })

  it('throws on a target with no usable locator', () => {
    expect(() => buildArgs({ action: 'click', target: {} })).toThrow(/no locator/)
  })
})
