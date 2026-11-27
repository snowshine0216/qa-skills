// Names for the run folder and the run copies, and the plan for deleting the run folder. Pure.
const MAX_NAME = 200;
const UNSAFE = /[^A-Za-z0-9 _.()-]/g;

const sanitise = text => String(text ?? '').replace(UNSAFE, '_');

export function runFolderName(runId) {
  if (!runId) throw new Error('runFolderName needs a run id');
  return sanitise(runId).slice(0, MAX_NAME);
}

export function copyName(prefix, objectName, n) {
  if (!prefix) throw new Error('copyName needs a prefix');
  if (!Number.isInteger(n)) throw new Error('copyName needs an integer number');
  return `${sanitise(prefix)}_${n}_${sanitise(objectName)}`.slice(0, MAX_NAME);
}

const isUnder = (item, folderId) => (item.ancestors ?? []).some(ancestor => ancestor.id === folderId);

function refusal(item, folderId) {
  if (item.id === folderId) return 'the run folder itself';
  if (!isUnder(item, folderId)) return 'not under the run folder';
  if (item.type === undefined || item.type === null) return 'no type';
  return null;
}

const depth = item => (item.ancestors ?? []).length;

// Deeper items first, so a subfolder is empty by the time its own delete comes.
export function deletionPlan({ folderId, items }) {
  if (!folderId) throw new Error('deletionPlan needs the run folder id');
  const judged = items.map(item => ({ item, reason: refusal(item, folderId) }));
  const allowed = judged.filter(entry => !entry.reason).map(entry => entry.item);
  return {
    delete: [...allowed].sort((a, b) => depth(b) - depth(a)).map(({ id, type }) => ({ id, type })),
    refuse: judged.filter(entry => entry.reason).map(({ item, reason }) => ({ id: item.id, reason })),
  };
}
