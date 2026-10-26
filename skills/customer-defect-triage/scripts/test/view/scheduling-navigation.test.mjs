import { describe, expect, it } from 'vitest'
import { renderShell } from '../../../static/render-shell.mjs'

describe('scheduling attention navigation', () => {
  it('keeps the human-review URL while labeling its combined queue', () => {
    const html = renderShell({ view: 'human-review', freshness: 'now' })
    const link = html.match(/<a href="\/?\?view=human-review"[^>]*>[^<]+<\/a>/)?.[0] ?? ''

    expect(link).toContain('href="/?view=human-review"')
    expect(link).toContain('aria-current="page"')
    expect(link).toContain('Needs AI or human schedule')
  })
})
