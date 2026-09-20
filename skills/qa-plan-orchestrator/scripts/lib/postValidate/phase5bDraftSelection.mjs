export function resolveAcceptedPhase5bDraftPath({
  draftPath,
  reconciledDraftPath,
}) {
  return String(reconciledDraftPath || '').trim() || draftPath
}
