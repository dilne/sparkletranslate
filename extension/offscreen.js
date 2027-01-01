const MAX_CACHED = 2000;
const cache = new Map();
const translators = new Map(); // language -> promise of Chrome's translator

function getChromeTranslator(language) {
  if (!translators.has(language)) {
    translators.set(language, Translator.create(languagePair(language)).catch((error) => {
      translators.delete(language); // try again next time, e.g. once setup has been done
      throw error;
    }));
  }
  return translators.get(language);
}

const engines = {
  async chrome(text, language) {
    return (await getChromeTranslator(language)).translate(text);
  },
  async opus(text, language) {
    return opus.translate(text, language);
  },
};

// With `words`, also finds the first of them that can be swapped in the (only) text.
async function translateAll({ texts, words = [], ...choice }) {
  const { language } = choice;
  if (texts.some((text) => text.length > MAX_SENTENCE_CHARS)) throw new Error('Text too long');
  const engine = usableEngine(choice);
  if (!engine) throw new Error(`No translator available for ${language}`);
  if (engine === 'opus' && !(await isOpusReady(language))) throw new Error('Setup needed');
  const translate = async (text) => {
    const key = `${engine}:${language}:${text}`;
    if (!cache.has(key)) {
      const translated = await engines[engine](text, language);
      if (cache.size >= MAX_CACHED) cache.delete(cache.keys().next().value);
      cache.set(key, translated);
      return translated;
    }
    return cache.get(key);
  };

  const translations = await Promise.all(texts.map(translate));
  for (const { word, noun } of words) {
    const alone = await translate(word);
    const translation = findTranslatedWord({ language, word, noun, alone, sentence: translations[0] });
    if (translation) return { translations, match: { word, translation } };
  }
  return { translations };
}

chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
  if (message.type !== 'offscreen-translate') return;
  translateAll(message).then(
    sendResponse,
    (error) => sendResponse({ error: String(error) }),
  );
  return true;
});
