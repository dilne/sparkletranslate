// Finds which word in a translated sentence is the translation of one English word.
// The word is also translated by itself. It only counts if it turns up in the sentence too,
// so a word with several meanings is skipped unless both agree on the meaning.

const ARTICLES = {
  es: /^(?:el|la|los|las|un|una|unos|unas)\s+/i,
  de: /^(?:der|die|das|den|dem|des|ein|eine|einen|einem|einer)\s+/i,
};

// Each returns the forms of a word that count as the same word.
const WORD_FORMS = {
  es(word, noun) {
    const forms = [word, word.replace(/s$/, ''), word.replace(/es$/, '')];
    // Only adjectives change with gender. For nouns it can be another word: casa, caso.
    return noun ? forms : forms.map((form) => form.replace(/[ao]$/, ''));
  },
  de(word, noun) {
    const plain = word.replace(/ä/g, 'a').replace(/ö/g, 'o').replace(/ü/g, 'u');
    const endings = noun ? ['e', 'en', 'n', 'er', 'ern', 's', 'es'] : ['e', 'en', 'er', 'es', 'em'];
    return [plain, ...endings.filter((end) => plain.endsWith(end)).map((end) => plain.slice(0, -end.length))];
  },
};

function findTranslatedWord({ language, word, noun, alone, sentence }) {
  const wanted = alone.trim().replace(ARTICLES[language], '').replace(/[.!?¡¿]/g, '').toLowerCase();
  if (!/^\p{L}{3,}$/u.test(wanted) || wanted === word.toLowerCase()) return null;

  let candidates = sentence.match(/\p{L}+/gu) ?? [];
  if (language === 'de') { // nouns always have a capital
    candidates = candidates.filter((candidate) => /^\p{Lu}/u.test(candidate) === noun);
  }
  const exact = candidates.find((candidate) => candidate.toLowerCase() === wanted);
  const formsOf = (text) => WORD_FORMS[language](text.toLowerCase(), noun).filter((form) => form.length >= 3);
  const wantedForms = new Set(formsOf(wanted));
  const found = exact ?? candidates.find((candidate) => formsOf(candidate).some((form) => wantedForms.has(form)));
  if (!found) return null;
  return language === 'de' && noun ? found : found.toLowerCase();
}
