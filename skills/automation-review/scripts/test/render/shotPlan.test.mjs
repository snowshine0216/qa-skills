import { describe, it, expect } from 'vitest'
import { buildCards } from '../../lib/render/cards.mjs'
import { PAGE_CAP_BYTES, capShots, dropAll, lightboxCost, needsShots, noteMargin, planShots, shotSets, thumbCost, visualStats } from '../../lib/render/shotPlan.mjs'
import { PNG_URI, SPECTRE, imagesOf, shotCase } from './fixtures/shots.mjs'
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

describe('capShots (page cap: full-size copies first, then thumbs, from the last card back)', () => {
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

  it('drops the last card\'s full-size copies first', () => {
    expect(drops(capShots(plan, 1000, full - sum(imgs.slice(3), lightboxCost)))).toEqual([null, null, null, 'lightbox', 'lightbox', 'lightbox'])
  })

  it('then every full-size copy, then thumbs from the last card', () => {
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
