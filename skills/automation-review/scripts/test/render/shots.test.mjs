import { describe, it, expect } from 'vitest'
import { buildCards } from '../../lib/render/cards.mjs'
import { hostSet } from '../../lib/render/escape.mjs'
import { capShots, lightboxCost, noteMargin, planShots, thumbCost } from '../../lib/render/shotPlan.mjs'
import { renderShots } from '../../lib/render/shots.mjs'
import { PNG_URI, SPECTRE, THUMB_URI, VIEW_URI, copiesOf, imagesOf, shotCase } from './fixtures/shots.mjs'

const HOSTS = hostSet(['http://spectre.test:3000/'])
const entryOf = (cases, images = imagesOf(cases), spectre = []) => {
  const cards = buildCards(cases, ['ViewA'])
  return { cards, plan: planShots(cards, { images, spectre }) }
}

describe('renderShots', () => {
  it('renders the ref .shots: Spectre link in .lbl, three thumbs with :target lightboxes (no JavaScript)', () => {
    const { plan } = entryOf([shotCase()])
    const [entry] = [...plan.values()][0]
    const html = renderShots(entry, HOSTS)
    expect(html).toBe([
      `<div class="shots"><div class="lbl">Spectre: <a href="${SPECTRE}#test_900" target="_blank">grid-suite/runs/42#test_900</a></div>`,
      ...['baseline', 'test', 'diff'].map((r) =>
        `<figure><a href="#c1_1_1_${r}"><img class="thumb" src="${PNG_URI}" alt="${r}"></a><figcaption>${r}</figcaption></figure><a href="#_" class="lb" id="c1_1_1_${r}"><img src="${PNG_URI}" alt="${r} full"></a>`),
      '</div>',
    ].join(''))
    expect(html).not.toMatch(/<script|onclick|onload/i)
    expect(html).toMatchSnapshot()
  })

  it('notes dropped larger views (thumb kept, no dangling lightbox link) and dropped images, keeping the Spectre link', () => {
    const cases = [shotCase()]
    const { plan } = entryOf(cases)
    const imgs = [...plan.values()][0][0].sets[0].images
    const noLightbox = noteMargin(plan) + imgs.reduce((n, img) => n + thumbCost(img), 0)
    const [lightboxDropped] = [...capShots(plan, 0, noLightbox).values()][0]
    const html = renderShots(lightboxDropped, HOSTS)
    expect(html).toContain(`<figure><img class="thumb" src="${PNG_URI}" alt="baseline"><figcaption>baseline</figcaption></figure>`)
    expect(html).not.toContain('class="lb"')
    expect(html).toContain('<div class="lbl">Larger views of baseline, test, diff dropped to fit the 25 MB page; open them in Spectre.</div>')
    const [thumbsDropped] = [...capShots(plan, 0, 0).values()][0]
    const bare = renderShots(thumbsDropped, HOSTS)
    expect(bare).not.toContain('<img')
    expect(bare).toContain(`<a href="${SPECTRE}#test_900" target="_blank">`)
    expect(bare).toContain('<div class="lbl">Thumbnails and larger views of baseline, test, diff dropped to fit the 25 MB page; open them in Spectre.</div>')
  })

  it('thumbs embed the .thumb.jpg copy, lightboxes the .view.jpg copy', () => {
    const cases = [shotCase()]
    const { plan } = entryOf(cases, { ...imagesOf(cases), ...copiesOf(cases) })
    const html = renderShots([...plan.values()][0][0], HOSTS)
    expect(html).toContain(`<a href="#c1_1_1_diff"><img class="thumb" src="${THUMB_URI}" alt="diff"></a>`)
    expect(html).toContain(`<a href="#_" class="lb" id="c1_1_1_diff"><img src="${VIEW_URI}" alt="diff full"></a>`)
    expect(html).not.toContain(PNG_URI)
    const [noLightbox] = [...capShots(plan, 0, noteMargin(plan) + [...plan.values()][0][0].sets[0].images.reduce((n, i) => n + thumbCost(i), 0)).values()][0]
    const dropped = renderShots(noLightbox, HOSTS)
    expect(dropped).not.toContain(VIEW_URI)
    expect(dropped.match(new RegExp(`src="${THUMB_URI}"`, 'g'))).toHaveLength(3)
  })

  it('a partial drop names exactly the roles dropped (baseline first, diff kept longest)', () => {
    const cases = [shotCase()]
    const { plan } = entryOf(cases)
    const imgs = [...plan.values()][0][0].sets[0].images
    const all = noteMargin(plan) + imgs.reduce((n, i) => n + thumbCost(i) + lightboxCost(i), 0)
    const [partial] = [...capShots(plan, 0, all - lightboxCost(imgs[0]) - lightboxCost(imgs[1])).values()][0]
    const html = renderShots(partial, HOSTS)
    expect(html).toContain('<div class="lbl">Larger views of baseline, test dropped to fit the 25 MB page; open them in Spectre.</div>')
    expect(html).toContain('class="lb" id="c1_1_1_diff"')
    expect(html).toContain(`<a href="${SPECTRE}#test_900" target="_blank">`)
  })

  it('a shot without images shows "Spectre images missing (<reason>)"', () => {
    const kase = shotCase({ over: { evidence: [] } })
    const { plan } = entryOf([kase], {}, [{ caseId: kase.caseId, url: `${SPECTRE}#test_7`, images: 0, reason: 'only 1 of 3 images on the Spectre run page' }])
    const html = renderShots([...plan.values()][0][0], HOSTS)
    expect(html).toBe(`<div class="shots"><div class="lbl">Spectre: <a href="${SPECTRE}#test_7" target="_blank">grid-suite/runs/42#test_7</a></div><div class="lbl">Spectre images missing (only 1 of 3 images on the Spectre run page)</div></div>`)
    const none = entryOf([shotCase({ over: { evidence: [] } })], {}).plan
    expect(renderShots([...none.values()][0][0], HOSTS)).toBe('<div class="shots"><div class="lbl">Spectre images missing (no Spectre link in the console)</div></div>')
  })

  it('a non-image file is not embedded and is noted', () => {
    const cases = [shotCase()]
    const images = { ...imagesOf(cases), [cases[0].evidence[3].path]: Buffer.from('GIF89a') }
    const html = renderShots([...entryOf(cases, images).plan.values()][0][0], HOSTS)
    expect(html.match(/class="thumb"/g)).toHaveLength(2)
    expect(html).toContain('<div class="lbl">diff image not embedded (not a PNG or JPEG file)</div>')
  })

  it('never links a Spectre URL off the allowlist or with javascript:, and escapes the label', () => {
    const kase = shotCase({ over: { evidence: [] } })
    const records = [{ caseId: kase.caseId, url: 'javascript:alert("x")', images: 0, reason: 'r' }, { caseId: kase.caseId, url: 'http://evil.test/suites/a/runs/1#test_2', images: 0, reason: 'r' }]
    const html = renderShots([...entryOf([kase], {}, records).plan.values()][0][0], HOSTS)
    expect(html).not.toMatch(/href="(javascript|http:\/\/evil)/i)
    expect(html).toContain('Spectre: javascript:alert(&quot;x&quot;)')
    expect(html).toContain('Spectre: a/runs/1#test_2')
  })
})
