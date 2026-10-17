import { describe, expect, it } from 'vitest'
import {
  figureHtml,
  htmlEscape,
  mentionHtml,
  panelHtml,
  smartLinkHtml,
  statusHtml,
  tableHtml,
} from '../../lib/comment/html.mjs'

const COLON_UUID = '557058:b64c7bdb-467c-45c2-b768-25e219dec3cc'
const HEX_24 = '5f3d2c1b0a9e8d7c6b5a4f3e'

describe('htmlEscape', () => {
  it('escapes <script> and &', () => {
    expect(htmlEscape('<script>')).toBe('&lt;script&gt;')
    expect(htmlEscape('AM&&AM')).toBe('AM&amp;&amp;AM')
  })
})

describe('mentionHtml', () => {
  it('requires id', () => {
    expect(() => mentionHtml({ name: 'Mengya Peng' })).toThrow(/id/i)
  })

  it('accepts a colon-uuid accountId and prefixes @', () => {
    const html = mentionHtml({ id: COLON_UUID, name: 'Mengya Peng' })
    expect(html).toBe(
      `<span data-type="mention" data-user-id="${COLON_UUID}">@Mengya Peng</span>`,
    )
  })

  it('accepts a 24-hex accountId', () => {
    expect(mentionHtml({ id: HEX_24, name: '@Alice' })).toContain(`data-user-id="${HEX_24}"`)
    expect(mentionHtml({ id: HEX_24, name: '@Alice' })).toContain('>@Alice</span>')
  })

  it('throws when the display name is only @', () => {
    expect(() => mentionHtml({ id: HEX_24, name: '' })).toThrow(/name/i)
    expect(() => mentionHtml({ id: HEX_24, name: '@' })).toThrow(/name/i)
  })
})

describe('statusHtml', () => {
  it('rejects an unknown color', () => {
    expect(() => statusHtml({ text: 'Pass', color: 'pink' })).toThrow(/color/i)
  })
})

const FILE_UUID = 'a7c0bdd8-21e4-4eb5-89d2-b7f25cc999c3'
const UPLOAD_COLLECTION = 'upload-user-collection--958473222'

describe('figureHtml', () => {
  it('requires collection', () => {
    expect(() => figureHtml({ id: FILE_UUID, alt: 'shot' })).toThrow(/collection/i)
  })

  it('rejects a whitespace-only collection', () => {
    expect(() => figureHtml({
      id: FILE_UUID,
      collection: '   ',
      alt: 'shot',
    })).toThrow(/collection/i)
  })

  it('rejects FILE_ID and COLLECTION placeholders', () => {
    expect(() => figureHtml({
      id: 'FILE_ID',
      collection: UPLOAD_COLLECTION,
      alt: 'shot',
    })).toThrow(/id|uuid/i)
    expect(() => figureHtml({
      id: FILE_UUID,
      collection: 'COLLECTION',
      alt: 'shot',
    })).toThrow(/collection|placeholder/i)
    expect(() => figureHtml({
      id: FILE_UUID,
      collection: 'FILE_ID',
      alt: 'shot',
    })).toThrow(/collection|placeholder/i)
    expect(() => figureHtml({
      id: FILE_UUID,
      collection: 'MEDIA_ID',
      alt: 'shot',
    })).toThrow(/collection|placeholder/i)
  })

  it('pairs width with data-width-type="percentage"', () => {
    const html = figureHtml({
      id: `  ${FILE_UUID}  `,
      collection: `  ${UPLOAD_COLLECTION}  `,
      alt: 'shot',
      caption: 'Single-click Skoda',
    })
    expect(html).toContain('data-width-type="percentage"')
    expect(html).toContain('data-width="60"')
    expect(html).toContain(`data-id="${FILE_UUID}"`)
    expect(html).toContain(`data-collection="${UPLOAD_COLLECTION}"`)
    expect(html).toContain('</figure><p>Single-click Skoda</p>')
    expect(html).not.toContain('<figcaption>')
  })
})

describe('smartLinkHtml', () => {
  it('has an empty body and data-card-appearance', () => {
    const html = smartLinkHtml({ href: 'https://github.com/mstr-kiai/mojojs/pull/10173' })
    expect(html).toBe(
      '<a href="https://github.com/mstr-kiai/mojojs/pull/10173" data-card-appearance="inline"></a>',
    )
  })
})

describe('tableHtml', () => {
  it('escapes cell text and renders a status cell', () => {
    const html = tableHtml({
      headers: ['Step', 'Result'],
      rows: [['<script>', { status: { text: 'Pass', color: 'green' } }]],
    })
    expect(html).toContain('<th>Step</th>')
    expect(html).toContain('<td>&lt;script&gt;</td>')
    expect(html).toContain('data-type="status"')
    expect(html).toContain('data-color="green"')
    expect(html).toContain('>Pass</span>')
  })
})

describe('panelHtml', () => {
  it('emits panel-success', () => {
    expect(panelHtml({ type: 'success', innerHtml: 'ok' })).toBe(
      '<div data-type="panel-success"><p>ok</p></div>',
    )
  })
})
