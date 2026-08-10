import { createReviewCenterController } from './reviewCenterController.js'

export const loadReviewCenter = async ({ api, getState, setState, draw }) => {
  try {
    const reviewCenter = await api.reviewCenter()
    setState({ ...getState(), reviewCenter })
  } catch (error) {
    setState({ ...getState(), error: `Review Center data is unavailable: ${error.message}`, errorSource: 'review-center-startup' })
  }
  draw()
}

export const bindReviewCenter = ({ controller, document }) => Object.freeze({
  click: button => {
    const action = button.dataset.action
    if (action === 'close-review-action') controller.closeDialog()
    else if (action === 'confirm-review-action') controller.confirmAction()
    else if (action === 'refresh-review-action') controller.refreshStale()
    else if (action === 'review-center-tab') controller.selectTab(button.dataset.tab)
    else if (action === 'review-center-expand') controller.toggleQueueContent(button.dataset.id, button.dataset.digest)
    else if (action === 'review-center-retry-preview') controller.retryQueueContent(button.dataset.id, button.dataset.digest)
    else if (action === 'inline-review-retry') controller.retryInlineAction({
      surface: button.dataset.surface, artifactId: button.dataset.id, digest: button.dataset.digest,
    })
    else if (action === 'inline-review-action' && button.dataset.reviewAction) controller.submitInlineAction({
      surface: button.dataset.surface, artifactId: button.dataset.id, action: button.dataset.reviewAction,
      digest: button.dataset.digest, status: button.dataset.status, version: Number(button.dataset.version),
    })
    else if (action === 'review-center-action') {
      if (button.dataset.reviewAction === 'open') controller.openArtifact(button, button.dataset.id)
      else controller.openActionDialog(button, button.dataset.id, button.dataset.reviewAction, button.dataset.inlineKey)
    } else return false
    return true
  },
  input: event => {
    if (event.target.dataset.action === 'inline-review-action') {
      controller.updateInlineRationale(event.target.dataset.surface, event.target.dataset.id, event.target.dataset.digest, event.target.value)
      return true
    }
    if (event.target.dataset.action === 'review-center-rationale' || event.target.id === 'review-center-rationale') {
      controller.updateInlineRationale(event.target.dataset.id, event.target.dataset.digest, event.target.value)
      return true
    }
    if (event.target.id !== 'review-action-comment') return false
    controller.updateComment(event.target.value)
    return true
  },
  change: event => {
    const key = ({ 'review-center-status': 'status', 'review-center-kind': 'kind', 'review-center-current': 'current' })[event.target.id]
    if (!key) return false
    controller.updateFilters({ [key]: event.target.value })
    return true
  },
  keydown: event => {
    if (!event.target.matches('[data-action="review-center-tab"]') || !['ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(event.key)) return false
    event.preventDefault()
    const tabs = [...document.querySelectorAll('[data-action="review-center-tab"]')]
    const current = tabs.indexOf(event.target)
    const index = event.key === 'Home' ? 0 : event.key === 'End' ? tabs.length - 1
      : (current + (event.key === 'ArrowRight' ? 1 : -1) + tabs.length) % tabs.length
    const id = tabs[index]?.id
    tabs[index]?.click()
    document.getElementById(id)?.focus({ preventScroll: true })
    return true
  },
})

export const createReviewCenterFeature = options => {
  const controller = createReviewCenterController(options)
  return Object.freeze({ controller, bindings: bindReviewCenter({ controller, document: options.document }) })
}
