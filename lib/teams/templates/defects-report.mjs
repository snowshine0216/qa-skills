import { textBlock, factSet } from '../adaptive-cards.mjs'

// Pure: build a Teams Adaptive Card for a defects analysis completion notification
// Accepts { runKey, reportPath, featureTitle? }
export function buildDefectsReportCard({ runKey, reportPath, featureTitle }) {
  const body = [
    textBlock('Defects Analysis Complete').bold().accent().build(),
    factSet()
      .add('Run Key', runKey)
      .add('Feature', featureTitle ?? runKey)
      .add('Report', reportPath)
      .build(),
  ]

  return { body, actions: [], mentionEntities: [] }
}
