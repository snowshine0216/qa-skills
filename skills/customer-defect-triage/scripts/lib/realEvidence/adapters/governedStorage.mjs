import { validateRelocatedArtifactTree } from '../../stageTrust/transition.mjs'
import { governedDurableRecordPaths } from './durableRecords.mjs'

export const validateStage2RelocatedStorage = async (artifactRoot, safeRoot, fs, migration, postMigrationFiles = [], attemptVersions = ['v2', 'v3', 'v4', 'v5', 'v6', 'v7']) => {
  const tree = await fs.listBoundFiles(artifactRoot), files = tree.files ?? tree
  const durable = (await Promise.all(attemptVersions.map((attemptVersion) => governedDurableRecordPaths({ artifactRoot, safeRoot, files,
    snapshot: tree.snapshot, readBound: fs.readBound, attemptVersion })))).flat()
  if (tree.snapshot) await fs.validateBoundSnapshot(tree.snapshot)
  await validateRelocatedArtifactTree(artifactRoot, { ...migration,
    postMigrationFiles: [...postMigrationFiles, ...durable] }, fs)
  const finalTree = await fs.listBoundFiles(artifactRoot), finalFiles = finalTree.files ?? finalTree
  const finalDurable = (await Promise.all(attemptVersions.map((attemptVersion) => governedDurableRecordPaths({ artifactRoot, safeRoot, files: finalFiles,
    snapshot: finalTree.snapshot, readBound: fs.readBound, attemptVersion })))).flat()
  if (JSON.stringify(finalDurable) !== JSON.stringify(durable)) throw new Error('RELOCATED_ARTIFACT_TREE_INVALID')
  if (finalTree.snapshot) await fs.validateBoundSnapshot(finalTree.snapshot)
  if (tree.snapshot) await fs.validateBoundSnapshot(tree.snapshot)
}
