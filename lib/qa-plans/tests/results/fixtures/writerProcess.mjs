import { fork } from 'node:child_process';
import { fileURLToPath } from 'node:url';

export function startWriter(runDir, column, value, pause) {
  const child = fork(fileURLToPath(new URL('./writeCellsWorker.mjs', import.meta.url)),
    [runDir, column, value, pause ?? 'none'], { stdio: ['ignore', 'ignore', 'pipe', 'ipc'] });
  const messages = [];
  const waiters = [];
  child.on('message', message => {
    messages.push(message);
    waiters.filter(waiter => waiter.event === message.event).forEach(waiter => waiter.resolve(message));
  });
  const exited = new Promise(resolve => child.once('exit', resolve));
  const wait = event => messages.some(message => message.event === event)
    ? Promise.resolve(messages.find(message => message.event === event))
    : new Promise(resolve => waiters.push({ event, resolve }));
  return { child, wait, exited, resume: () => child.send('resume'),
    stop: async () => { if (child.exitCode === null && child.signalCode === null) child.kill('SIGKILL'); await exited; } };
}

export const settleOrWait = async promise => {
  let timer;
  try {
    return await Promise.race([promise, new Promise(resolve => { timer = setTimeout(resolve, 300); })]);
  } finally { clearTimeout(timer); }
};
