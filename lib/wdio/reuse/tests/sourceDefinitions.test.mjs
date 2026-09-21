import { describe, expect, it } from 'vitest'
import { sourceDefinitions } from '../sourceDefinitions.mjs'

describe('sourceDefinitions target parser', () => {
  it('uses the checkout parser for TypeScript class methods', () => {
    let options
    const result = sourceDefinitions('class Owner { open(): void {} }', {
      path: 'tests/wdio/pageObjects/Owner.ts',
      targetParserFn: (_text, received) => {
        options = received
        return {
          type: 'File',
          program: {
            type: 'Program',
            body: [{
              type: 'ClassDeclaration',
              body: {
                type: 'ClassBody',
                body: [{
                  type: 'ClassMethod', computed: false,
                  key: { type: 'Identifier', name: 'open' },
                }],
              },
            }],
          },
        }
      },
    })
    expect(result).toEqual({ definitions: ['open'], error: null })
    expect(options.plugins).toEqual(['typescript', 'jsx'])
  })

  it('fails TypeScript resolution when the checkout parser is unavailable', () => {
    const result = sourceDefinitions('class Owner { open(): void {} }', {
      path: 'tests/wdio/pageObjects/Owner.ts',
    })
    expect(result.definitions).toEqual([])
    expect(result.error).toMatch(/target WDIO Babel parser is required/)
  })

  it('uses TypeScript and JSX plugins for TSX owners', () => {
    let plugins
    const result = sourceDefinitions('class Owner { render(): JSX.Element {} }', {
      path: 'tests/wdio/pageObjects/Owner.tsx',
      targetParserFn: (_text, options) => {
        plugins = options.plugins
        return {
          type: 'File',
          program: {
            type: 'Program',
            body: [{
              type: 'ClassMethod', computed: false,
              key: { type: 'Identifier', name: 'render' },
            }],
          },
        }
      },
    })
    expect(result.definitions).toEqual(['render'])
    expect(plugins).toEqual(['typescript', 'jsx'])
  })
})
