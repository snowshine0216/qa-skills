import { createReviewCenterPreviewController } from './reviewCenterPreviewController.js'
import { createReviewCenterSubmissionController } from './reviewCenterSubmissionController.js'

export const createReviewCenterController = ({
  api, getState, setState, draw, document, randomUUID = () => crypto.randomUUID(),
  openArtifact: openArtifactHandler,
}) => {
  const commit = next => { setState(next); draw() }
  const dialog = () => getState().modalStack.at(-1)
  const focus = id => document.getElementById(id)?.focus({ preventScroll: true })
  const preview = createReviewCenterPreviewController({ api, getState, commit })
  const submission = createReviewCenterSubmissionController({
    api, getState, commit, dialog, focus, randomUUID,
  })
  const selectTab = tab => commit({
    ...getState(), reviewCenterView: { ...getState().reviewCenterView, tab },
  })
  const updateFilters = filters => commit({
    ...getState(),
    reviewCenterView: {
      ...getState().reviewCenterView,
      filters: { ...getState().reviewCenterView.filters, ...filters },
      transientVisibleArtifactIds: [],
    },
  })
  const openArtifact = async (trigger, id) => openArtifactHandler?.(trigger, id)
  const invalidatePreview = () => undefined

  return Object.freeze({
    selectTab, updateFilters, openArtifact, invalidatePreview, ...preview, ...submission,
  })
}
