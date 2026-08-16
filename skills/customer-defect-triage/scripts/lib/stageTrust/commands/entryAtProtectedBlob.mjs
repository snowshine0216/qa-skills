export const entryAtProtectedBlob = (blobs, lookup) => async (commit, path) => {
  const recorded = blobs?.[path];
  return recorded ? { type: "blob", oid: recorded.oid, mode: recorded.mode } : lookup(commit, path);
};
