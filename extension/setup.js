const SAMPLE = 'You are ready to browse.';
const button = document.getElementById('download');
const progress = document.getElementById('progress');
const status = document.getElementById('status');

const showProgress = (fraction) => { if (fraction > 0) progress.value = fraction; };

const downloads = {
  async chrome(language) {
    const translator = await Translator.create({
      ...languagePair(language),
      monitor: (m) => m.addEventListener('downloadprogress', (e) => showProgress(e.loaded)),
    });
    const sample = await translator.translate(SAMPLE);
    translator.destroy();
    return sample;
  },
  async opus(language) {
    const sample = await opus.translate(SAMPLE, language, { download: true, onProgress: showProgress });
    opus.stop(); // the hidden page loads its own copy
    return sample;
  },
};

(async () => {
  const settings = await chrome.storage.local.get(DEFAULT_SETTINGS);
  const { name, opus: model } = LANGUAGES[settings.language];
  const engine = usableEngine(settings);

  const intro = document.getElementById('intro');
  if (!engine) {
    intro.textContent = `This browser has no translator for ${name}. Try desktop Chrome 138 or later.`;
    return;
  }
  if (engine === 'opus' && model.bundled) {
    intro.textContent = `${name} comes with the extension, so there's nothing to download.`;
    return;
  }
  intro.textContent = engine === 'chrome'
    ? `Chrome needs to download its English to ${name} translator.`
    : `Sprinkle Translate needs to download the Opus-MT English to ${name} model (${model.size}) from huggingface.co.`;
  button.disabled = false;

  // Chrome only lets its translator download after a click, which is why this page exists.
  button.onclick = async () => {
    button.disabled = true;
    progress.hidden = false;
    status.textContent = 'Downloading… This can take a few minutes. Keep this tab open.';
    try {
      const sample = await downloads[engine](settings.language);
      button.hidden = true;
      status.textContent = `${sample} (${SAMPLE})`;
      await chrome.storage.local.set({ modelReadyAt: Date.now() }); // wakes up open tabs
    } catch (error) {
      button.disabled = false;
      status.textContent = `The download didn't work: ${error.message}`;
      if (engine === 'chrome' && model) status.textContent += ' You can switch to Opus-MT in the extension\'s menu.';
    }
    progress.hidden = true;
  };
})();
