import markdownit from 'markdown-it'

const renderer = markdownit({
  html: false,
  linkify: false,
  typographer: false,
  breaks: false,
})

const defaultValidateLink = renderer.validateLink.bind(renderer)

// markdown-it permits a small data:image allowlist by default. Dashboard
// artifacts never need inline data URLs, so this boundary is intentionally
// stricter: every data: destination remains inert.
renderer.validateLink = (url) => {
  const normalized = String(url ?? '').trim().toLowerCase()
  return !normalized.startsWith('data:') && defaultValidateLink(url)
}

/** Pure, deterministic conversion. Raw HTML stays escaped; unsafe URLs stay text. */
export const renderMarkdown = (source) => renderer.render(String(source ?? ''))
