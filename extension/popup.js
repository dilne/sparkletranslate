const $ = (id) => document.getElementById(id);

(async () => {
  const settings = await chrome.storage.local.get(DEFAULT_SETTINGS);
  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
  const url = tab?.url ? new URL(tab.url) : null;

  $('enabled').checked = settings.enabled;
  $('enabled').onchange = () => chrome.storage.local.set({ enabled: $('enabled').checked });

  for (const [code, { name }] of Object.entries(LANGUAGES)) $('language').add(new Option(name, code));
  $('language').value = settings.language;
  $('language').onchange = () => {
    settings.language = $('language').value;
    chrome.storage.local.set({ language: settings.language });
    showEngine();
  };
  $('engine').onchange = () => {
    settings.engine = $('engine').value;
    chrome.storage.local.set({ engine: settings.engine });
    showEngine();
  };
  showEngine();

  $('level').onchange = () => {
    settings.level = $('level').value;
    chrome.storage.local.set({ level: settings.level });
  };

  $('words').onchange = () => {
    settings.words = $('words').checked;
    chrome.storage.local.set({ words: settings.words });
  };

  $('percent').value = settings.percent;
  const showPercent = () => { $('percent-value').textContent = `${$('percent').value}%`; };
  showPercent();
  $('percent').oninput = showPercent;
  $('percent').onchange = () => chrome.storage.local.set({ percent: Number($('percent').value) });

  if (url && /^https?:$/.test(url.protocol)) {
    $('site-row').hidden = false;
    $('host').textContent = url.hostname;
    $('site').checked = !settings.disabledSites.includes(url.hostname);
    $('site').onchange = () => {
      const others = settings.disabledSites.filter((host) => host !== url.hostname);
      settings.disabledSites = $('site').checked ? others : [...others, url.hostname];
      chrome.storage.local.set({ disabledSites: settings.disabledSites });
    };
  }

  function showEngine() {
    const [chromeOption, opusOption] = $('engine').options;
    const { opus: model, noChrome, noWords, onlyLevel } = LANGUAGES[settings.language];
    chromeOption.disabled = noChrome || !('Translator' in self);
    opusOption.disabled = !model;
    opusOption.textContent = model?.label ?? 'Opus-MT';
    $('level').value = usableLevel(settings);
    $('level').disabled = Boolean(onlyLevel);
    $('words').checked = settings.words && !noWords;
    $('words').disabled = Boolean(noWords);
    $('engine').value = usableEngine(settings) ?? '';
    showSetupIfNeeded();
  }

  // Each translator and language has its own one-time download.
  async function showSetupIfNeeded() {
    const { language } = settings;
    const engine = usableEngine(settings);
    const ready = engine === 'opus'
      ? await isOpusReady(language)
      : engine === 'chrome' && (await Translator.availability(languagePair(language))) === 'available';
    if (language !== settings.language || engine !== usableEngine(settings)) return; // changed while checking
    $('setup').textContent = `Finish ${LANGUAGES[language].name} setup`;
    $('setup').hidden = ready;
  }
  $('setup').onclick = () => chrome.tabs.create({ url: 'setup.html' });
})();
