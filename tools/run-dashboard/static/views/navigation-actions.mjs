import { api, clearFailure } from '../core/api.mjs'
import { $, el } from '../core/dom.mjs'
import { current, readFiltersFromUrl, show, ticket } from '../core/navigation.mjs'
import { closeAnnotationPopover } from './annotations-popover-lifecycle.mjs'
import { renderL0 } from './feature-board.mjs'
import { renderL2 } from './run-detail.mjs'
import { renderL1 } from './run-timeline.mjs'
import { disposeLiveRefresh, startLiveRefresh } from '../core/live-refresh.mjs'

export async function openFeature(ctx, feature) {
  clearFailure(ctx)
  const issued = ticket(ctx)
  const body = await api(ctx, '/api/feature/' + encodeURIComponent(feature))
  if (!current(ctx, issued)) return
  ctx.transition({ timeline: body.aggregate, detail: null })
  renderL1(ctx, (skill, key, runId) => openRun(ctx, skill, key, runId))
  show(ctx, 1)
}

export async function openFeatureTrack(ctx, skill, feature) {
  clearFailure(ctx)
  const issued = ticket(ctx)
  const body = await api(ctx, '/api/feature/' + encodeURIComponent(skill) + '/' + encodeURIComponent(feature))
  if (!current(ctx, issued)) return
  ctx.transition({ timeline: body.timeline, detail: null })
  renderL1(ctx, (nextSkill, key, runId) => openRun(ctx, nextSkill, key, runId))
  show(ctx, 1)
}

export async function openRun(ctx, skill, feature, runId) {
  disposeLiveRefresh(ctx)
  clearFailure(ctx)
  closeAnnotationPopover(ctx)
  const issued = ticket(ctx)
  const body = await api(ctx, '/api/run/' + encodeURIComponent(skill) + '/' + encodeURIComponent(feature) + '/' + encodeURIComponent(runId))
  if (!current(ctx, issued)) return
  ctx.transition({
    detail: body.detail,
    detailSource: body.source,
    detailProvenance: body.provenance || null,
    detailNotice: body.notice || null,
    annotations: body.annotations || null,
    artifactFilter: [],
    phaseFilter: 'all',
  })
  renderL2(ctx)
  show(ctx, 2)
  startLiveRefresh(ctx, { skill, feature, runId })
}

export async function loadDigest(ctx) {
  try {
    ctx.transition({ digest: (await api(ctx, '/api/annotations')).digest, digestError: null })
  } catch (error) {
    // Recorded, not thrown: a failure here must not blank a board that is
    // otherwise fine. annotationPanel() renders the reason in its place.
    ctx.transition({ digest: null, digestError: String(error && error.message ? error.message : error) })
  }
}

export async function openHash(ctx) {
  const parts = decodeURIComponent(ctx.window.location.hash.replace(/^#/, '')).split('/').filter(Boolean)
  if (parts.length >= 3) {
    await openFeatureTrack(ctx, parts[0], parts[1])
    await openRun(ctx, parts[0], parts[1], parts[2])
  } else if (parts.length === 2) await openFeatureTrack(ctx, parts[0], parts[1])
  else if (parts.length === 1) await openFeature(ctx, parts[0])
  else {
    ticket(ctx)
    show(ctx, 0)
  }
}

export async function boot(ctx) {
  const body = await api(ctx, '/api/index')
  ctx.transition({ l0: body.l0, index: body.index })
  await loadDigest(ctx)
  readFiltersFromUrl(ctx)
  renderL0(
    ctx,
    (feature) => openFeature(ctx, feature),
    (skill, feature, runId) => openRun(ctx, skill, feature, runId),
  )
  show(ctx, 0)

  if (body.walk_errors && body.walk_errors.length) {
    $(ctx, 'L0').insertBefore(el(ctx, 'div', { cls: 'callout red' }, [
      el(ctx, 'b', { text: 'This index is incomplete. ' }),
      body.walk_errors.length + ' directories could not be read, so runs under them are missing from every count on '
      + 'this page: ' + body.walk_errors.join('; '),
    ]), $(ctx, 'L0').firstChild)
  }
  if (body.source_errors && body.source_errors.length) {
    $(ctx, 'L0').insertBefore(el(ctx, 'div', { cls: 'callout red' }, [
      el(ctx, 'b', { text: 'Some run sources were rejected. ' }),
      body.source_errors.length + ' validated coordinates are missing from this index: ' + body.source_errors.join('; '),
    ]), $(ctx, 'L0').firstChild)
  }

  await openHash(ctx)
}
