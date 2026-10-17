import { JSDOM } from 'jsdom'
import { describe, expect, it } from 'vitest'
import { figureHtml } from '../../lib/comment/html.mjs'

const COLLECTION = 'upload-user-collection--958473222'
const FIRST_ID = 'a7c0bdd8-21e4-4eb5-89d2-b7f25cc999c3'
const SECOND_ID = 'c2d18e5c-a21b-4ea1-8615-576ad91f568f'

const parseFragment = (html) => new JSDOM(`<body>${html}</body>`).window.document.body

describe('figureHtml captions', () => {
  it('places escaped captions in paragraphs after adjacent media-only figures', () => {
    const html = [
      figureHtml({
        id: FIRST_ID,
        collection: COLLECTION,
        alt: 'first <shot>',
        caption: 'First <result> & details',
      }),
      figureHtml({
        id: SECOND_ID,
        collection: COLLECTION,
        alt: 'second shot',
        caption: 'Second result',
        width: 75,
      }),
    ].join('')
    const body = parseFragment(html)
    const [firstFigure, firstCaption, secondFigure, secondCaption] = body.children

    expect([...body.children].map(({ tagName }) => tagName)).toEqual([
      'FIGURE',
      'P',
      'FIGURE',
      'P',
    ])
    expect(firstFigure.children).toHaveLength(1)
    expect(firstFigure.querySelector('figcaption')).toBeNull()
    expect(firstFigure.nextElementSibling).toBe(firstCaption)
    expect(firstCaption.textContent).toBe('First <result> & details')
    expect(firstCaption.outerHTML).toBe('<p>First &lt;result&gt; &amp; details</p>')
    expect(firstFigure.firstElementChild.dataset.id).toBe(FIRST_ID)
    expect(firstFigure.firstElementChild.dataset.collection).toBe(COLLECTION)
    expect(firstFigure.firstElementChild.dataset.alt).toBe('first <shot>')
    expect(firstFigure.dataset.width).toBe('60')
    expect(firstFigure.dataset.widthType).toBe('percentage')
    expect(secondFigure.children).toHaveLength(1)
    expect(secondFigure.nextElementSibling).toBe(secondCaption)
    expect(secondCaption.textContent).toBe('Second result')
    expect(secondFigure.firstElementChild.dataset.id).toBe(SECOND_ID)
    expect(secondFigure.dataset.width).toBe('75')
  })

  it('keeps media-only output unchanged when caption is omitted', () => {
    expect(figureHtml({
      id: FIRST_ID,
      collection: COLLECTION,
      alt: 'shot',
    })).toBe(
      `<figure data-type="media-single" data-layout="center" data-width="60" data-width-type="percentage"><div data-type="media" data-media-type="file" data-id="${FIRST_ID}" data-collection="${COLLECTION}" data-alt="shot"></div></figure>`,
    )
  })
})
