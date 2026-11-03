const AI_LABEL_SOURCE_IDS = ['ai-labels', 'ai-label-candidates']
// Only a run that read both existing label sources completely establishes absence.
export const readBothCompletely = sources => AI_LABEL_SOURCE_IDS
  .every(sourceId => sources.some(({ definition, read }) => definition.sourceId === sourceId && read.status === 'complete'))
