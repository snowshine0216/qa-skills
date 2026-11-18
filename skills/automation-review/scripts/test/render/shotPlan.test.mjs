import { describe, it, expect } from 'vitest'
import { buildCards } from '../../lib/render/cards.mjs'
import { PAGE_CAP_BYTES, capShots, dropAll, lightboxCost, needsShots, noteMargin, planShots, shotSets, thumbCost, visualStats } from '../../lib/render/shotPlan.mjs'
import { JPEG_VIEW, PNG_1X1, PNG_URI, SPECTRE, THUMB_URI, VIEW_URI, copiesOf, imagesOf, shotCase } from './fixtures/shots.mjs'
import { makeCase } from './fixtures/synthetic.mjs'

const plainCase = () => makeCase({ job: 'Plain_WDIO', n: 1, tcId: 'TC1', title: 't', signature: 'cccc0000' })

describe('needsShots', () => {
  it('a screenshot-mismatch signal or an IMAGE decision', () => {
    expect(needsShots(shotCase())).toBe(true)
    expect(needsShots(plainCase())).toBe(false)
    expect(needsShots({ ...plainCase(), decision: { class: 'IMAGE' } })).toBe(true)
  })
})

describe('shotSets', () => {
  it('splits the evidence at each spectre-run entry', () => {
    const sets = shotSets(shotCase({ shots: 2 }), [])
    expect(sets.map((s) => [s.url, s.images.map((i) => i.role), s.reason])).toEqual([
      [`${SPECTRE}#test_900`, ['baseline', 'test', 'diff'], null],
      [`${SPECTRE}#test_901`, ['baseline', 'test', 'diff'], null],
    ])
  })

  it('adds the reason of a shot missing images from run.json gather.spectre (page read or not)', () => {
    const kase = shotCase({ over: { evidence: [] } })
    const records = [
      { caseId: kase.caseId, url: `${SPECTRE}#test_5`, images: 0, reason: 'Spectre run page not read (timeout)' },
      { caseId: 'other', url: 'x', images: 0, reason: 'not mine' },
    ]
    expect(shotSets(kase, records)).toEqual([{ url: `${SPECTRE}#test_5`, images: [], reason: 'Spectre run page not read (timeout)' }])
  })

  it('a qualifying case with no link at all says so', () => {
    expect(shotSets(shotCase({ over: { evidence: [] } }), [])).toEqual([{ url: null, images: [], reason: 'no Spectre link in the console' }])
  })
})

describe('planShots', () => {
  it('embeds only PNG/JPEG bytes as data URIs, with lightbox ids unique per card, case, set and role', () => {
    const a = shotCase({ tcId: 'TC3001', signature: 'abab1212' })
    const b = shotCase({ tcId: 'TC3002', signature: 'abab1212', shots: 2 })
    const cards = buildCards([a, b, plainCase()], ['ViewA'])
    const images = { ...imagesOf([a, b]), [b.evidence[1].path]: Buffer.from('<svg onload=alert(1)>') }
    const plan = planShots(cards, { images, spectre: [] })
    const card = cards.find((c) => c.job === 'Shot_WDIO')
    const entries = plan.get(card.id)
    expect(plan.has(cards.find((c) => c.job === 'Plain_WDIO').id)).toBe(false)
    const ids = entries.flatMap((e) => e.sets.flatMap((s) => s.images.map((i) => i.id)))
    expect(new Set(ids).size).toBe(ids.length)
    expect(ids.slice(0, 3)).toEqual([`${card.id}_1_1_baseline`, `${card.id}_1_1_test`, `${card.id}_1_1_diff`])
    expect(entries[0].sets[0].images[0]).toMatchObject({ role: 'baseline', uri: PNG_URI, note: null, drop: null })
    expect(entries[1].sets[0].images[0]).toMatchObject({ role: 'baseline', uri: null, note: 'baseline image not embedded (not a PNG or JPEG file)' })
  })

  it('an image file that could not be read is noted', () => {
    const a = shotCase()
    const plan = planShots(buildCards([a], ['ViewA']), { images: {}, spectre: [] })
    expect([...plan.values()][0][0].sets[0].images[2].note).toBe('diff image not embedded (file not readable)')
  })
})

describe('planShots with the JPEG copies made at gather', () => {
  const imagesOfPlan = (plan) => [...plan.values()].flatMap((es) => es.flatMap((e) => e.sets.flatMap((s) => s.images)))

  it('the thumb embeds <name>.thumb.jpg and the lightbox <name>.view.jpg', () => {
    const a = shotCase()
    const plan = planShots(buildCards([a], ['ViewA']), { images: { ...imagesOf([a]), ...copiesOf([a]) }, spectre: [] })
    expect(imagesOfPlan(plan).map((i) => [i.uri, i.viewUri, i.note])).toEqual(Array(3).fill([THUMB_URI, VIEW_URI, null]))
  })

  it('falls back to the original for a missing copy only', () => {
    const a = shotCase()
    const onlyThumbs = planShots(buildCards([a], ['ViewA']), { images: { ...imagesOf([a]), ...copiesOf([a], ['thumb']) }, spectre: [] })
    expect(imagesOfPlan(onlyThumbs).map((i) => [i.uri, i.viewUri])).toEqual(Array(3).fill([THUMB_URI, PNG_URI]))
    const none = planShots(buildCards([a], ['ViewA']), { images: imagesOf([a]), spectre: [] })
    expect(imagesOfPlan(none).map((i) => [i.uri, i.viewUri])).toEqual(Array(3).fill([PNG_URI, PNG_URI]))
  })

  it('the lightbox embeds the smaller of its copy and the original (both signature-checked)', () => {
    const a = shotCase()
    const bigView = Object.fromEntries(Object.keys(copiesOf([a], ['view'])).map((p) => [p, Buffer.concat([JPEG_VIEW, Buffer.alloc(200)])]))
    const plan = planShots(buildCards([a], ['ViewA']), { images: { ...imagesOf([a]), ...copiesOf([a], ['thumb']), ...bigView }, spectre: [] })
    expect(imagesOfPlan(plan).map((i) => [i.uri, i.viewUri])).toEqual(Array(3).fill([THUMB_URI, PNG_URI]))
    const noOriginal = planShots(buildCards([a], ['ViewA']), { images: copiesOf([a]), spectre: [] })
    expect(imagesOfPlan(noOriginal).map((i) => [i.uri, i.viewUri])).toEqual(Array(3).fill([THUMB_URI, VIEW_URI]))
    const badOriginal = imagesOf([a], Buffer.from('<x>'))
    const plan2 = planShots(buildCards([a], ['ViewA']), { images: { ...badOriginal, ...copiesOf([a]) }, spectre: [] })
    expect(imagesOfPlan(plan2).map((i) => i.viewUri)).toEqual(Array(3).fill(VIEW_URI))
  })

  it('a copy without a JPEG/PNG signature is never embedded (the original is used)', () => {
    const a = shotCase()
    const bad = Object.fromEntries(Object.keys(copiesOf([a])).map((p) => [p, Buffer.from('<svg onload=alert(1)>')]))
    const plan = planShots(buildCards([a], ['ViewA']), { images: { ...imagesOf([a]), ...bad }, spectre: [] })
    expect(imagesOfPlan(plan).map((i) => [i.uri, i.viewUri])).toEqual(Array(3).fill([PNG_URI, PNG_URI]))
  })

  it('sizes: the thumb costs its thumb URI, the lightbox its view URI', () => {
    const a = shotCase()
    const [img] = imagesOfPlan(planShots(buildCards([a], ['ViewA']), { images: { ...imagesOf([a]), ...copiesOf([a]) }, spectre: [] }))
    expect(thumbCost(img)).toBe(THUMB_URI.length + 96 + img.id.length + 2 * img.role.length)
    expect(lightboxCost(img)).toBe(VIEW_URI.length + 64 + img.id.length + img.role.length)
  })

  it('small copies keep every thumb and lightbox under a cap the full-size originals overflow', () => {
    const cases = [shotCase({ job: 'A_WDIO', tcId: 'TC1', signature: 'aaaa0001' }), shotCase({ job: 'B_WDIO', tcId: 'TC2', signature: 'aaaa0002' })]
    const cards = buildCards(cases, ['ViewA'])
    const bigPng = Buffer.concat([PNG_1X1, Buffer.alloc(3000)])
    const originals = planShots(cards, { images: imagesOf(cases, bigPng), spectre: [] })
    const withCopies = planShots(cards, { images: { ...imagesOf(cases, bigPng), ...copiesOf(cases) }, spectre: [] })
    const cap = 1000 + noteMargin(withCopies) + imagesOfPlan(withCopies).reduce((n, img) => n + thumbCost(img) + lightboxCost(img), 0)
    const drops = (p) => imagesOfPlan(p).map((i) => i.drop)
    expect(drops(capShots(withCopies, 1000, cap))).toEqual(Array(6).fill(null))
    expect(drops(capShots(originals, 1000, cap))).toEqual(Array(6).fill('thumb'))
  })
})

describe('capShots (page cap: lightbox copies by role first, then thumbs, from the last card back)', () => {
  const cases = [shotCase({ job: 'A_WDIO', tcId: 'TC1', signature: 'aaaa0001' }), shotCase({ job: 'B_WDIO', tcId: 'TC2', signature: 'aaaa0002' })]
  const cards = buildCards(cases, ['ViewA'])
  const plan = planShots(cards, { images: imagesOf(cases), spectre: [] })
  const imgs = [...plan.values()].flatMap((es) => es.flatMap((e) => e.sets.flatMap((s) => s.images)))
  const sum = (list, cost) => list.reduce((n, img) => n + cost(img), 0)
  // The page with everything: base + note margin + each image's thumb and lightbox.
  const full = 1000 + noteMargin(plan) + sum(imgs, thumbCost) + sum(imgs, lightboxCost)
  const drops = (p) => [...p.values()].flatMap((es) => es.flatMap((e) => e.sets.flatMap((s) => s.images.map((i) => i.drop))))

  it('keeps everything under the cap', () => {
    expect(PAGE_CAP_BYTES).toBe(25 * 1024 * 1024)
    expect(drops(capShots(plan, 1000, full))).toEqual(Array(6).fill(null))
  })

  // imgs: [A baseline, A test, A diff, B baseline, B test, B diff]
  it('drops lightbox copies by role: baseline (last card first), then test, diff last', () => {
    const [aBase, aTest, aDiff, bBase, bTest, bDiff] = imgs
    const without = (list) => full - sum(list, lightboxCost)
    const L = 'lightbox'
    expect(drops(capShots(plan, 1000, without([bBase])))).toEqual([null, null, null, L, null, null])
    expect(drops(capShots(plan, 1000, without([bBase, aBase])))).toEqual([L, null, null, L, null, null])
    expect(drops(capShots(plan, 1000, without([bBase, aBase, bTest])))).toEqual([L, null, null, L, L, null])
    expect(drops(capShots(plan, 1000, without([bBase, aBase, bTest, aTest])))).toEqual([L, L, null, L, L, null])
    expect(drops(capShots(plan, 1000, without([bBase, aBase, bTest, aTest, bDiff])))).toEqual([L, L, null, L, L, L])
    expect(drops(capShots(plan, 1000, without([bBase, aBase, bTest, aTest, bDiff, aDiff])))).toEqual(Array(6).fill(L))
  })

  it('then every lightbox copy, then thumbs from the last card', () => {
    const noLightbox = full - sum(imgs, lightboxCost)
    expect(drops(capShots(plan, 1000, noLightbox))).toEqual(Array(6).fill('lightbox'))
    expect(drops(capShots(plan, 1000, noLightbox - sum(imgs.slice(4), thumbCost)))).toEqual(['lightbox', 'lightbox', 'lightbox', 'lightbox', 'thumb', 'thumb'])
    expect(drops(dropAll(plan))).toEqual(Array(6).fill('thumb'))
  })

  it('does not mutate the plan', () => {
    capShots(plan, 1000, 1000)
    expect(drops(plan)).toEqual(Array(6).fill(null))
  })
})

describe('visualStats', () => {
  it('counts screenshot-mismatch cases, and those with all three images or a noted drop', () => {
    const full = shotCase({ job: 'A_WDIO', tcId: 'TC1', signature: 'aaaa0001' })
    const missing = shotCase({ job: 'B_WDIO', tcId: 'TC2', signature: 'aaaa0002', over: { evidence: [] } })
    const dropped = shotCase({ job: 'C_WDIO', tcId: 'TC3', signature: 'aaaa0003' })
    const cases = [full, missing, dropped, plainCase()]
    const cards = buildCards(cases, ['ViewA'])
    const plan = capShots(planShots(cards, { images: imagesOf([full, dropped]), spectre: [] }), 1000, 0)
    expect(visualStats(cases, plan)).toEqual({ visualCases: 3, visualCasesWithShots: 2 })
    expect(visualStats(cases, new Map())).toEqual({ visualCases: 3, visualCasesWithShots: 0 })
  })
})
