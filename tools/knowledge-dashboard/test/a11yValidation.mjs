const requiredActions = Object.freeze(['promote', 'approve', 'request-changes', 'reject', 'feedback'])
const requiredActionProofs = Object.freeze([
  'initial_textarea_focus', 'reverse_wrap', 'forward_wrap', 'close_returns_to_trigger',
])

const actionProofValid = result => requiredActionProofs.every(proof => result?.[proof] === true)

export const reviewCenterInteractionValid = interaction => (
  requiredActions.every(action => actionProofValid(interaction.actions?.[action]))
  && interaction.success?.initial_status_region_count === 0
  && interaction.success?.status_region_count === 1
  && interaction.success?.meaningful_dynamic_announcements === 1
  && interaction.success?.banner_close_focused === true
  && interaction.success?.keyboard_banner_close === true
)
