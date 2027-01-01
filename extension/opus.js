// Talks to opus-worker.js. Used by the hidden translator page, the popup and the setup page.

// Whether the model has been downloaded.
async function isOpusReady(language) {
  const model = LANGUAGES[language]?.opus;
  if (!model) return false;
  if (model.bundled) return true;
  const cache = await caches.open('opus-mt'); // also used in opus-worker.js
  const files = ['encoder_model_quantized', 'decoder_model_merged_quantized'].map((name) =>
    cache.match(`https://huggingface.co/${model.id}/resolve/${model.revision}/onnx/${name}.onnx`));
  return (await Promise.all(files)).every(Boolean);
}

const opus = {
  IDLE_MS: 5 * 60 * 1000, // then free the model's memory
  worker: null,
  waiting: new Map(), // request id -> { resolve, reject, onProgress }
  nextId: 1,
  idleTimer: null,

  translate(text, language, { download = false, onProgress } = {}) {
    clearTimeout(this.idleTimer);
    this.worker ??= this.start();
    const id = this.nextId++;
    return new Promise((resolve, reject) => {
      this.waiting.set(id, { resolve, reject, onProgress });
      this.worker.postMessage({ id, text, download, model: LANGUAGES[language].opus });
    });
  },

  start() {
    const worker = new Worker('opus-worker.js', { type: 'module' });
    worker.onmessage = ({ data }) => {
      if (data.progress !== undefined) {
        for (const { onProgress } of this.waiting.values()) onProgress?.(data.progress);
        return;
      }
      const { resolve, reject } = this.waiting.get(data.id);
      this.waiting.delete(data.id);
      if (data.error) reject(new Error(data.error));
      else resolve(data.translation);
      if (!this.waiting.size) this.idleTimer = setTimeout(() => this.stop(), this.IDLE_MS);
    };
    worker.onerror = (event) => this.stop(new Error(event.message || 'The translator stopped working.'));
    return worker;
  },

  stop(error) {
    clearTimeout(this.idleTimer);
    this.worker?.terminate();
    this.worker = null;
    for (const { reject } of this.waiting.values()) reject(error);
    this.waiting.clear();
  },
};
