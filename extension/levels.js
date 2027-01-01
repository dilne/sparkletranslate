// Decides whether an English sentence suits the reader's level. Shares one scope
// with content.js, which is loaded after it.

// Everyday words a beginner meets early on. Plurals and -s/-ing forms are worked out below.
const list = (words) => words.trim().split(/\s+/);

const ADJECTIVES = new Set(list(`
good bad big small large long short tall high low new old young hot cold warm cool easy hard
difficult simple fast slow quick happy sad angry tired hungry thirsty sick ill fine nice great beautiful pretty
ugly clean dirty full empty rich poor strong weak heavy light dark right wrong true false free busy ready safe
dangerous important different special favorite favourite famous popular interesting boring funny kind friendly quiet
loud cheap expensive possible impossible real sure closed alone married single public private perfect
red blue green yellow black white brown orange pink purple grey gray color colour
`));

const NOUNS = new Set(list(`
man men woman women child children boy girl baby person people friend family mother father mum mom dad parent
brother sister son daughter husband wife grandmother grandfather uncle aunt cousin name
doctor teacher student police artist writer actor singer king queen president boss
head face eye ear nose mouth hair hand arm leg foot feet body heart tooth teeth back
house home room kitchen bathroom bedroom door window wall floor table chair bed garden roof key lamp
city town village country street road place world earth school university hospital office shop store market bank
restaurant hotel church museum library park station airport beach sea ocean river lake mountain island forest
food water bread milk cheese meat fish chicken egg rice fruit apple banana vegetable potato tomato salt sugar coffee
tea wine beer juice breakfast lunch dinner cake chocolate ice soup salad
animal dog cat horse cow pig bird tree flower plant grass
car bus train plane bike bicycle boat ship taxi ticket trip map
sun moon star sky weather wind cloud fire air spring summer autumn fall winter
day night morning afternoon evening week month year hour minute time date birthday weekend moment
book page paper pen letter word story newspaper magazine picture photo film movie music song game football sport team
computer phone internet website email television tv radio camera video news message
money price job work company business number question answer problem idea thing part group side way life language
english spanish example history art science class lesson party gift clothes shirt shoe dress hat coat bag box
bottle glass cup plate knife size line list piece kind type health law war peace god
`));

const EVERYDAY_WORDS = new Set([...ADJECTIVES, ...NOUNS, ...list(`
a an the this that these those i you he she it we they me him her us them my your his its our their mine yours
who what where when why how which and or but because if so than then not no yes
am is are was were be do does did have has had can will want need like love go went come came get got make made
see saw look watch eat ate drink sleep live work play read write speak talk say said tell told ask answer know knew
think thought feel find found give gave take took put buy bought sell pay use open close start begin stop end finish
help learn study teach walk run drive travel visit wait call listen hear sit stand leave left arrive return bring
send show try turn wash cook clean cut carry wear meet met win won lose lost change choose build grow keep let
remember forget understand believe hope enjoy hate prefer happen rain snow sing dance swim fly smile laugh cry
follow join move stay enter save share click check add create sign search download welcome thank please sorry hello
to of in on at by for from with without about into over under up down out off near behind between before after
during until here there inside outside around through against
now today tomorrow yesterday tonight always never sometimes often usually again soon later early late still already
very too also only just really more most much many some any all every each both other another same few little less
well together maybe almost enough back away first second third last next once
one two three four five six seven eight nine ten eleven twelve twenty thirty hundred thousand million half
better best worse worst
monday tuesday wednesday thursday friday saturday sunday january february march april may june july august
september october november december
`)]);

// These need grammar that learners usually meet later (conditional, subjunctive, perfect tenses).
const LATER_GRAMMAR = new Set(list(`
would could should might must shall ought been being having whose whom whether although though unless despite
however therefore whereas thus hence nor wish
`));

const LEVELS = {
  beginner: { maxWords: 10, unfamiliar: (words) => (words >= 6 ? 2 : 1), simpleGrammar: true },
  intermediate: { maxWords: 15, unfamiliar: (words) => Math.floor(words * 0.4), simpleGrammar: false },
  advanced: { maxWords: 25, unfamiliar: () => Infinity, simpleGrammar: false },
};
const MIN_WORDS = 3;

function isEveryday(word, allowPast) {
  const forms = [word];
  if (word.endsWith('s')) forms.push(word.slice(0, -1), word.replace(/es$/, ''), word.replace(/ies$/, 'y'));
  const endings = allowPast ? /^(.{2,})(ing|ed)$/ : /^(.{2,})(ing)$/;
  const stem = word.match(endings)?.[1];
  if (stem) forms.push(stem, stem + 'e', stem.replace(/(.)\1$/, '$1'), stem.replace(/i$/, 'y'));
  return forms.some((form) => EVERYDAY_WORDS.has(form));
}

function suitsLevel(sentence, levelName) {
  const level = LEVELS[levelName] ?? LEVELS.beginner;
  const wordCount = sentence.split(/\s+/).length;
  if (wordCount < MIN_WORDS || wordCount > level.maxWords) return false;
  // A complete sentence, not a heading or the tail end of something.
  if (!/^["'“‘(]?\p{Lu}/u.test(sentence) || !/[.!?]["'”’)]*$/.test(sentence)) return false;
  if (level.simpleGrammar && /[;:()[\]—–]|['’](?:d|ve)\b/i.test(sentence)) return false;

  const words = sentence.replace(/’/g, "'").match(/\p{L}+(?:'\p{L}+)?/gu) ?? [];
  if (words.length < MIN_WORDS) return false;
  let unfamiliar = 0;
  let names = 0;
  for (const [i, original] of words.entries()) {
    const word = original.toLowerCase()
      .replace(/^won't$/, 'will').replace(/^can't$/, 'can')
      .replace(/n't$/, '').replace(/'(?:s|re|m|ll|d|ve)$/, '');
    if (level.simpleGrammar && LATER_GRAMMAR.has(word)) return false;
    if (i > 0 && word !== 'i' && /^\p{Lu}/u.test(original)) { names++; continue; }
    if (!isEveryday(word, !level.simpleGrammar)) unfamiliar++;
  }
  if (names * 2 >= words.length) return false; // a title or company name, not a sentence
  return unfamiliar <= level.unfamiliar(words.length);
}

// Everyday nouns and adjectives in a sentence that could be swapped one at a time.
function swappableWords(sentence) {
  if (sentence.split(/\s+/).length < MIN_WORDS || !/^["'“‘(]?\p{Lu}/u.test(sentence) ||
    !/[.!?]["'”’)]*$/.test(sentence)) return [];
  const found = [];
  // Whole lower-case words only: capitals are names, and hyphens join words.
  for (const { 0: word, index } of sentence.matchAll(/(?<![\p{L}\p{N}'’-])\p{Ll}{3,}(?![\p{L}\p{N}'’-])/gu)) {
    const forms = [word, word.replace(/s$/, ''), word.replace(/es$/, ''), word.replace(/ies$/, 'y')];
    const noun = forms.some((form) => NOUNS.has(form));
    if (noun || ADJECTIVES.has(word)) found.push({ word, index, noun });
  }
  // If a word is there twice, it's unclear which one was translated.
  return found.filter(({ word }) => found.filter((other) => other.word === word).length === 1);
}
