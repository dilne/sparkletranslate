// Runs the Opus-MT model in its own thread, so the extension's pages stay responsive.
import { pipeline, env } from './vendor/transformers.min.js';

env.cacheKey = 'opus-mt'; // also used in opus.js
env.useWasmCache = false;
env.localModelPath = new URL('./models/', import.meta.url).href;
// Half the cores, up to 4. Long sentences take about twice as long with only one.
env.backends.onnx.wasm.numThreads = Math.min(4, Math.ceil(navigator.hardwareConcurrency / 2));
env.backends.onnx.wasm.wasmPaths = {
  mjs: new URL('./vendor/ort-wasm-simd-threaded.mjs', import.meta.url).href,
  wasm: new URL('./vendor/ort-wasm-simd-threaded.wasm', import.meta.url).href,
};

const loaded = new Map(); // model id -> promise of a translator

function load(model, download) {
  if (!loaded.has(model.id)) {
    // Only the setup page may go online. Otherwise the model has to be saved already.
    const online = download && !model.bundled;
    env.allowLocalModels = !online;
    const progress = new Map();
    loaded.set(model.id, pipeline('translation', model.id, {
      revision: model.revision,
      dtype: 'q8',
      device: 'wasm',
      local_files_only: !online,
      progress_callback: ({ status, file, loaded: bytes, total }) => {
        if (status !== 'progress' || !file.endsWith('.onnx')) return;
        progress.set(file, bytes / total);
        // The two model files are about the same size.
        postMessage({ progress: [...progress.values()].reduce((a, b) => a + b, 0) / 2 });
      },
    }).catch((error) => {
      loaded.delete(model.id);
      throw error;
    }));
  }
  return loaded.get(model.id);
}

let queue = Promise.resolve(); // the model handles one sentence at a time

onmessage = ({ data: { id, model, text, download } }) => {
  queue = queue.then(async () => {
    try {
      const translate = await load(model, download);
      const [{ translation_text: translation }] = await translate(text);
      postMessage({ id, translation });
    } catch (error) {
      postMessage({ id, error: String(error?.message ?? error) });
    }
  });
};
