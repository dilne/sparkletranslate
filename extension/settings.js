// Shared by the content script, the hidden translator page, the popup and the setup page.

// Languages to learn. To add one, add an entry using a code Chrome's translator supports:
// https://developer.chrome.com/docs/ai/translator-api#supported-languages
// - opus: optional, a model for browsers without Chrome's translator. It's pinned to one
//   revision so it can't change unexpectedly. `bundled` ones are in the models folder.
// - noChrome: Chrome's translator doesn't support this language.
// - noWords: don't swap single words, because words.js can't match them in this language.
// - onlyLevel: keeps to one level, for translators that are only good enough for that.
const LANGUAGES = {
  es: {
    name: 'Spanish',
    opus: {
      id: 'Xenova/opus-mt-en-es',
      revision: '4b002a4c7edd54a7ced58877258b87f7efd3f892',
      size: '113 MB',
    },
  },
  de: {
    name: 'German',
    opus: {
      id: 'Xenova/opus-mt-en-de',
      revision: '1ca130c44c4c5441ef16d48aae521a424ab644f7',
      size: '106 MB',
    },
  },
  cy: {
    name: 'Welsh (experimental)',
    noChrome: true,
    noWords: true,
    onlyLevel: 'beginner',
    opus: {
      id: 'techiaith/mt-dspec-health-en-cy',
      label: 'Techiaith',
      bundled: true,
    },
  },
};

const DEFAULT_SETTINGS = {
  enabled: true,
  language: 'es',
  engine: 'chrome', // or 'opus'
  level: 'beginner',
  percent: 100,
  words: true, // swap single words in sentences that are too hard
  disabledSites: [],
};

// Longer text is never translated, so a page can't tie up the translator with something huge.
const MAX_SENTENCE_CHARS = 300;

// Pages are always translated from English.
const languagePair = (language) => ({ sourceLanguage: 'en', targetLanguage: language });

// The translator to use: the chosen one if it's possible here, otherwise the other one.
function usableEngine({ engine, language }) {
  const possible = [];
  if ('Translator' in self && !LANGUAGES[language]?.noChrome) possible.push('chrome');
  if (LANGUAGES[language]?.opus) possible.push('opus');
  return possible.includes(engine) ? engine : possible[0];
}

const usableLevel = ({ level, language }) => LANGUAGES[language]?.onlyLevel ?? level;
