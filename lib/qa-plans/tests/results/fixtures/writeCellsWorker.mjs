import { writeRunCells } from '../../../results/writeCells.mjs';
import { writeFileAtomic } from '../../../../json-io.mjs';

const [runDir, column, value, pause = 'none'] = process.argv.slice(2);
const resume = () => new Promise(resolve => process.once('message', resolve));
process.send({ event: 'starting' });
try {
  const result = await writeRunCells({ runDir, selectEdits: async run => {
    process.send({ event: 'selected' });
    if (pause === 'select') await resume();
    return [{ row: column === 'Jira' ? run.defectCandidates[0] : run.automationCandidates[0], column, value }];
  } }, { writeFileAtomic: async (path, text) => {
    if (pause === 'publish') {
      process.send({ event: 'publishing' });
      await resume();
    }
    if (pause === 'fail') throw new Error('publication failed');
    await writeFileAtomic(path, text);
  } });
  process.send({ event: 'done', result });
} catch (error) {
  process.send({ event: 'done', error: error.message });
} finally { process.disconnect(); }
