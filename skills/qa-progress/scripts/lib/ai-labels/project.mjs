// T13-10 (addendum A1 D19, D20, D27): an issue is AI-involved (M12) when it carries any of these labels.
// `ai-escaped` (M13) is deliberately not one of them.
export const AI_INVOLVED_LABELS = ['ai-discovered', 'ai-filed', 'ai-assisted', 'ai-fix-confirmation']

export const isAiInvolved = aiLabels => aiLabels.some(label => AI_INVOLVED_LABELS.includes(label))
