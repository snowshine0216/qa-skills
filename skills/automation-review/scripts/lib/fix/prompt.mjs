// The fix prompt's one source (owner decision 2026-11-21: fixes run from any session), pure: a frame (scheduled
// session D, or the interactive `run.sh fix`) holds exactly one {{FIX_RULES}} slot for the shared rules
// (prompts/fix-rules.md). The composed template is then filled by renderPrompt (schedule/sessionPlan.mjs).
export const FIX_RULES_SLOT = '{{FIX_RULES}}'

export const withFixRules = (frame, rules) => {
  const slots = frame.split(FIX_RULES_SLOT).length - 1
  if (slots !== 1) throw new Error(`a fix prompt frame needs exactly one ${FIX_RULES_SLOT} slot (found ${slots})`)
  return frame.replace(FIX_RULES_SLOT, () => rules.trim())
}
