const requiredActions = Object.freeze(['promote', 'approve', 'request-changes', 'reject', 'feedback'])
const requiredActionProofs = Object.freeze([
  'initial_textarea_focus', 'reverse_wrap', 'forward_wrap', 'close_returns_to_trigger',
])

const actionProofValid = result => requiredActionProofs.every(proof => result?.[proof] === true)
const geometryKeys = Object.freeze(['desktop:dark', 'desktop:light', 'tablet:dark', 'tablet:light', 'mobile:dark', 'mobile:light'])

export const reviewCenterGeometryValid = geometry => {
  if (!Array.isArray(geometry) || geometry.length !== geometryKeys.length) return false
  const keys = geometry.map(result => `${result?.viewport}:${result?.theme}`)
  return keys.every((key, index) => key === geometryKeys[index])
    && geometry.every(result => result.row_containment_valid === true
      && result.dialog_layout_valid === true
      && result.heading_close_overlap_px === 0)
}

export const reviewCenterInteractionValid = interaction => (
  requiredActions.every(action => actionProofValid(interaction.actions?.[action]))
  && interaction.success?.initial_status_region_count === 0
  && interaction.success?.status_region_count === 1
  && interaction.success?.meaningful_dynamic_announcements === 1
  && interaction.success?.banner_close_focused === true
  && interaction.success?.keyboard_banner_close === true
)
