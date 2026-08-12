import {
  clearFailure,
  loud,
  readArtifactResponse,
  readFailureDetail,
  readMarkdownResponse,
  showFailure,
} from '../core/api.mjs'
import { $, clear, el, tag } from '../core/dom.mjs'
import { trialBadges, trialCoordinate } from './run-banners.mjs'
import { bytes } from '../core/format.mjs'
import { current, show, ticket } from '../core/navigation.mjs'

export async function openArtifact(ctx, artifact, url) {
  clearFailure(ctx)
  const issued = ticket(ctx)
  const isMarkdown = markdownArtifact(artifact)
  const response = await ctx.fetch(isMarkdown ? renderedArtifactUrl(ctx, url) : url)
  if (!response.ok) {
    const detail = await readFailureDetail(response)
    if (current(ctx, issued)) {
      showFailure(ctx, new Error(`${artifact.name} could not be served (HTTP ${response.status}) — ${detail}`))
    }
    return
  }
  const received = isMarkdown
    ? { isPng: false, payload: await readMarkdownResponse(response) }
    : await readArtifactResponse(ctx, response)
  const { isPng } = received
  const { payload } = received
  if (!current(ctx, issued)) {
    if (isPng) ctx.window.URL.revokeObjectURL(payload.objectUrl)
    return
  }
  releaseArtifactObjectUrl(ctx)
  if (isPng) ctx.transition({ artifactObjectUrl: payload.objectUrl })
  $L3(ctx, artifact, response.status, response.headers.get('x-artifact-sha256'), payload)
  show(ctx, 3)
}

const artifactLookup = (artifact) => /(?:^|\/)artifact_lookup_[^/]*\.md$/i.test(String(artifact.path || ''))
const markdownArtifact = (artifact) => /\.md$/i.test(String(artifact.path || '')) && !artifactLookup(artifact)

const renderedArtifactUrl = (ctx, url) => {
  const rendered = new ctx.window.URL(url, ctx.window.location.href)
  rendered.searchParams.set('view', 'rendered')
  return rendered.pathname + rendered.search
}

export function releaseArtifactObjectUrl(ctx) {
  if (!ctx.state.artifactObjectUrl) return
  ctx.window.URL.revokeObjectURL(ctx.state.artifactObjectUrl)
  ctx.transition({ artifactObjectUrl: null })
}

// Identity and served provenance are kept apart (design §3.3): a relocated
// row's `servedPath` legitimately differs from its canonical `identityPath`,
// and comparing their hashes there would report a false "BYTES DIFFER" for
// the expected, intentional case of a rejected artifact archived elsewhere.
//
// `artifact.relocated` is an explicit flag from the ledger's own
// `artifact_state`, not `servedPath !== identityPath`: the server realpaths
// every `open_path`, including a present row's own canonical path, so string
// comparison alone calls an ordinary artifact "relocated" wherever the run
// tree sits behind a symlink (`/tmp` → `/private/tmp` on macOS).
export function $L3(ctx, artifact, status, servedSha, text) {
  const root = $(ctx, 'L3')
  clear(ctx, root)
  const identityPath = artifact.identityPath ?? artifact.path
  const identitySha256 = artifact.identitySha256 ?? artifact.sha256 ?? null
  const servedPath = artifact.servedPath ?? artifact.path
  const liveServedSha256 = servedSha ?? artifact.servedSha256 ?? null
  const relocated = artifact.relocated === true
  const matches = !relocated && liveServedSha256 && identitySha256 ? liveServedSha256 === identitySha256 : null

  root.appendChild(el(ctx, 'div', { cls: 'sect' }, [
    el(ctx, 'div', { cls: 'sect-hd' }, [
      el(ctx, 'h2', { text: artifact.name }),
      ...(ctx.state.detail?.run ? trialBadges(ctx, ctx.state.detail.run) : []),
      el(ctx, 'span', { cls: 'cnt', text: bytes(ctx, artifact.bytes) + ' · declared by the run report' }),
    ]),
    trialCoordinate(ctx.state.detail?.run)
      ? el(ctx, 'div', { cls: 'artifact-trial-coordinate', text: trialCoordinate(ctx.state.detail.run) })
      : null,
    el(ctx, 'div', { cls: 'viewer' }, [
      el(ctx, 'div', { cls: 'viewer-hd' }, [
        el(ctx, 'div', { cls: 'path-block' }, [
          el(ctx, 'span', { cls: 'path', text: identityPath }),
          relocated ? el(ctx, 'span', { cls: 'path path-served', text: 'served from ' + servedPath }) : null,
        ]),
        el(ctx, 'span', { cls: 'meta', text: 'HTTP ' + status }),
      ]),
      artifactViewerContent(ctx, ctx.state.detail && ctx.state.detail.run, artifact, status, text),
      el(ctx, 'div', { cls: 'viewer-ft' }, [
        el(ctx, 'span', { text: 'sha256 on disk  ' + (liveServedSha256 || '—') }),
        el(ctx, 'span', { text: 'sha256 in report  ' + (identitySha256 || '—') }),
        matches === null ? null : tag(ctx, matches ? 'bytes match the report' : 'BYTES DIFFER FROM THE REPORT', matches ? 'green' : 'red'),
      ]),
    ]),
  ]))
  return root
}

const imageViewerContent = (ctx, artifact, text) => {
  const node = el(ctx, 'div', { cls: 'viewer-bd' })
  const error = el(ctx, 'p', { cls: 'none' })
  const image = el(ctx, 'img', {
    src: text.objectUrl,
    alt: artifact.name || 'PNG artifact',
    style: 'display:block;max-width:100%;height:auto;margin:0 auto',
    on: { error: () => {
      error.textContent = (artifact.name || 'PNG artifact') + ' could not be decoded as an image.'
      error.className = 'callout red'
    } },
  })
  node.append(image, error)
  return node
}

const markdownViewerContent = (ctx, text) => {
  const rendered = el(ctx, 'div', { cls: 'markdown-rendered' })
  const parsed = new ctx.window.DOMParser().parseFromString(text.html, 'text/html')
  for (const child of [...parsed.body.childNodes]) rendered.appendChild(ctx.document.importNode(child, true))
  const raw = el(ctx, 'pre', { cls: 'markdown-raw', text: text.raw })
  raw.hidden = true
  const renderedButton = el(ctx, 'button', {
    cls: 'chip', type: 'button', text: 'Rendered', 'aria-label': 'Show rendered Markdown', 'aria-pressed': 'true',
  })
  const rawButton = el(ctx, 'button', {
    cls: 'chip', type: 'button', text: 'Raw', 'aria-label': 'Show raw Markdown', 'aria-pressed': 'false',
  })
  const select = (showRendered) => {
    rendered.hidden = !showRendered
    raw.hidden = showRendered
    renderedButton.setAttribute('aria-pressed', String(showRendered))
    rawButton.setAttribute('aria-pressed', String(!showRendered))
  }
  renderedButton.addEventListener('click', () => select(true))
  rawButton.addEventListener('click', () => select(false))
  return el(ctx, 'div', { cls: 'viewer-bd' }, [
    el(ctx, 'div', { cls: 'markdown-toolbar' }, [renderedButton, rawButton]), rendered, raw,
  ])
}

const markdownRawViewerContent = (ctx, text) => el(ctx, 'div', { cls: 'viewer-bd' }, [
  el(ctx, 'p', {
    cls: 'callout amber',
    text: 'Restart dashboard to enable rendered Markdown. Raw bytes remain safe and readable below.',
  }),
  el(ctx, 'pre', { cls: 'markdown-raw', text: text.raw }),
])

const artifactLookupContent = (ctx, run, content) => {
  const node = el(ctx, 'div', { cls: 'viewer-bd' })
  const pattern = /`((?:context|drafts)\/[^`\n]+|phase1_[^`\n]+_output\.md|coverage_preservation_audit_[^`\n]+\.json)`/g
  let cursor = 0
  for (const match of content.matchAll(pattern)) {
    node.appendChild(ctx.document.createTextNode(content.slice(cursor, match.index)))
    node.appendChild(artifactLookupAnchor(ctx, run, match[1]))
    cursor = match.index + match[0].length
  }
  node.appendChild(ctx.document.createTextNode(content.slice(cursor)))
  return node
}

const artifactLookupAnchor = (ctx, run, path) => {
  const query = new URLSearchParams({ skill: run.skill, feature: run.feature, run: run.run_id, path })
  return el(ctx, 'a', {
    text: path,
    title: path,
    on: { click: loud(ctx, () => openArtifact(ctx, { name: path, path }, '/api/artifact?' + query.toString())) },
  })
}

export function artifactViewerContent(ctx, run, artifact, status, text) {
  if (status === 200 && text?.kind === 'image') return imageViewerContent(ctx, artifact, text)
  if (status === 200 && text?.kind === 'markdown') return markdownViewerContent(ctx, text)
  if (status === 200 && text?.kind === 'markdown-raw') return markdownRawViewerContent(ctx, text)
  const content = status === 200 ? String(text) : 'could not read this artifact: ' + text
  if (status === 200 && run && artifactLookup(artifact)) {
    return artifactLookupContent(ctx, run, content)
  }
  return el(ctx, 'div', { cls: 'viewer-bd', text: content })
}
