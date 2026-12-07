let worker;
let sequence = 0;
const pending = new Map();
const unavailable = () => new Error('Не удалось оценить надёжность пароля.');

export function stopEstimator() {
  if (!worker) return;
  worker.terminate();
  worker = null;
  for (const request of pending.values()) request.reject(unavailable());
  pending.clear();
}

export function scoreEntries(entries) {
  if (!entries.length) return Promise.resolve([]);
  return new Promise((resolve, reject) => {
    if (!worker) {
      worker = new Worker(new URL('./strength-estimator.js', import.meta.url));
      worker.onmessage = ({ data: { id, scores, error } }) => {
        const request = pending.get(id);
        if (!request) return;
        pending.delete(id);
        if (error) request.reject(unavailable());
        else request.resolve(scores);
      };
      worker.onerror = stopEstimator;
      worker.onmessageerror = stopEstimator;
    }
    const id = ++sequence;
    pending.set(id, { resolve, reject });
    worker.postMessage({ id, entries: entries.map(({ service, login, password }) => ({ service, login, password })) });
  });
}

export const isWeak = (score) => score < 3;
