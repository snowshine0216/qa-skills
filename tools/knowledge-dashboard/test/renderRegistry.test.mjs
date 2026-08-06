import { describe, expect, it } from 'vitest'
import { createInitialState, routeFromHash } from '../static/viewState.js'
import { render } from '../static/render.js'

const stateFor = (view, overrides = {}) => ({ ...createInitialState('dark'), view, ...overrides })

describe('knowledge dashboard route registry', () => {
  it('labels and renders the Glossary destination', () => {
    const output = render(stateFor('glossary', {
      glossary: { application_state: 'pending-apply', entries: [{ abbreviation: 'DDA', expansion: 'data-driven assurance', version: 1, status: 'active' }] },
    }))

    expect(output).toContain('data-view="glossary"')
    expect(output).toContain('>Glossary</button>')
    expect(output).toContain('<h1>Company glossary</h1>')
  })

  it('preserves direct glossary reload state and targets mutation actions at the selected term', () => {
    expect(routeFromHash('#/glossary')).toBe('glossary')
    const output = render(stateFor('glossary', {
      glossary: { application_state: 'pending-apply', entries: [{ abbreviation: 'DDA', expansion: 'data-driven assurance', version: 1, status: 'active' }] },
    }))

    expect(output).toContain('data-action="glossary-update" data-abbreviation="DDA"')
    expect(output).toContain('data-action="glossary-archive" data-abbreviation="DDA"')
    expect(output).not.toContain('data-abbreviation="OTHER"')
  })

  it('reports an explicit diagnostic for an unknown route', () => {
    const output = render(stateFor('not-a-route'))

    expect(output).toContain('Unknown dashboard route: not-a-route')
    expect(output).not.toContain('<h1>Knowledge inventory</h1>')
  })
})
