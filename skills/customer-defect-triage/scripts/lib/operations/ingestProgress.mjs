import commentAuthorPolicy from '../../../config/comment-author-policy.json' with { type: 'json' }
import { classifyAuthor } from '../author-kind.mjs'
import { isNoProgress14Days } from '../lifecycle/identity.mjs'
import { deriveHydratedMeaningfulProgress } from '../lifecycle/progress.mjs'
import { hasLiveSourceScope } from '../source-scope.mjs'

const classifyCommentAuthor = (author) => classifyAuthor(author, commentAuthorPolicy)

export const lastMeaningfulProgressAtForIngest = ({ projects, record, bundle }) => {
  const updated = record.sourceRevision ?? bundle.issue?.fields?.updated ?? null
  if (!hasLiveSourceScope(projects)) return updated
  return deriveHydratedMeaningfulProgress({
    createdAt: bundle.issue?.fields?.created ?? null,
    comments: bundle.comments,
    changelog: bundle.changelog,
    classifyAuthorKind: classifyCommentAuthor,
  })
}

export const tagIngestProgress = (row, { projects, record, bundle, staleKeys, now }) => {
  const lastMeaningfulProgressAt = lastMeaningfulProgressAtForIngest({ projects, record, bundle })
  return {
    ...row,
    lastMeaningfulProgressAt,
    noProgress14Days: isNoProgress14Days({ lastMeaningfulProgressAt, now }),
    stale14d: staleKeys.has(row.issueKey),
  }
}
