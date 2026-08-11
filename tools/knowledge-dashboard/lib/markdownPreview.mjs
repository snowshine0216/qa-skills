import MarkdownIt from 'markdown-it'

const allowedLink = value => /^(https?:|mailto:|#)/i.test(String(value).trim())
const unsafeMarkdownLink = /\[([^\]]*)\]\(\s*(?!https?:|mailto:|#)[^)]+(?:\([^)]*\)[^)]*)*\)/gi
const markdown = new MarkdownIt({ html: false, linkify: true })

markdown.validateLink = allowedLink

export const renderPreviewContent = preview => {
  if (preview.preview_kind !== 'text' || preview.content == null) {
    return Object.freeze({ rendered_content: '', rendered_format: 'binary', rendered_notice: 'Binary content is not rendered.' })
  }
  if (!preview.path.endsWith('.md')) {
    return Object.freeze({
      rendered_content: '', rendered_format: 'text', rendered_notice: preview.truncated ? 'Text preview is truncated.' : null,
    })
  }
  return Object.freeze({
    rendered_content: markdown.render(preview.content.replace(unsafeMarkdownLink, '$1')), rendered_format: 'markdown',
    rendered_notice: preview.truncated ? 'Markdown preview is truncated.' : null,
  })
}
