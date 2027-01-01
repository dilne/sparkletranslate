(() => {
  const MARK = 'sprinkle-translate-sentence';
  const MAX_WORD_TRIES = 3; // words to try in a sentence before giving up on it
  const MAX_WORD_SENTENCE_CHARS = 180; // longer ones take too long to translate for one word
  const MAX_RUN_CHARS = 20000; // skip absurdly long paragraphs, which would slow the page down
  const MARGIN = 400; // how far off screen to translate ahead, in pixels
  // Never touched, and a sentence containing one of these is left alone.
  const SKIP = 'script,style,noscript,template,textarea,input,select,button,code,pre,kbd,samp,svg,math,' +
    'canvas,video,audio,iframe,object,img,nav,label,cite,[role=button],[role=textbox],[contenteditable=""],' +
    '[contenteditable=true],[contenteditable=plaintext-only],[translate=no],.notranslate';
  // Clicking has to keep working here, so sentences inside are left alone too.
  const LINK = 'a,summary,[role=link]';
  const ABBREVIATION = /(?:^|[\s("“])(?:Mr|Mrs|Ms|Dr|Prof|St|Sr|Jr|vs|etc|No|Inc|Ltd|e\.g|i\.e|(?:\p{Lu}\.)*\p{Lu})\.\s*$/u;

  const segmenter = new Intl.Segmenter('en', { granularity: 'sentence' });
  let settings = DEFAULT_SETTINGS;
  let generation = 0; // bumped on restart, so late replies are dropped

  // ---- Finding sentences ----

  const displayOf = (el) => getComputedStyle(el).display;
  const isInline = (display) => display === 'inline' || display === 'contents';

  // Splits a block into runs of inline text. Each piece is { text, node }, where
  // node is null if the text can't be replaced (links, code, already translated).
  function textRuns(block) {
    const runs = [];
    let run = [];
    const flush = () => { if (run.length) runs.push(run); run = []; };

    const walk = (parent, replaceable) => {
      for (const child of parent.childNodes) {
        if (child.nodeType === Node.TEXT_NODE) {
          run.push({ text: child.data, node: replaceable ? child : null });
        } else if (child.nodeType !== Node.ELEMENT_NODE) {
          continue;
        } else if (child.classList.contains(MARK)) {
          run.push({ text: originals.get(child)?.english ?? child.textContent, node: null, translated: true });
        } else if (child.tagName === 'BR') {
          flush();
        } else {
          const display = displayOf(child);
          if (display === 'none') continue;
          if (!isInline(display) && !display.startsWith('inline')) flush();
          else if (!isInline(display) || child.matches(SKIP)) run.push({ text: '\uFFFC', node: null });
          else walk(child, replaceable && !child.matches(LINK));
        }
      }
    };
    walk(block, true);
    flush();
    return runs;
  }

  function sentencesIn(text) {
    const sentences = [];
    let joinNext = false;
    for (const { segment, index } of segmenter.segment(text)) {
      if (joinNext) sentences.at(-1).text += segment;
      else sentences.push({ text: segment, start: index });
      joinNext = ABBREVIATION.test(sentences.at(-1).text); // "Dr. Smith" isn't two sentences
    }
    return sentences;
  }

  // Picks by hash rather than at random, so a page looks the same when revisited.
  function hashOf(text) {
    let hash = 2166136261;
    for (let i = 0; i < text.length; i++) hash = Math.imul(hash ^ text.charCodeAt(i), 16777619);
    hash = Math.imul(hash ^ (hash >>> 15), 2246822507);
    return (hash ^ (hash >>> 13)) >>> 0;
  }
  const isChosen = (text) => hashOf(text) % 100 < settings.percent;

  // Where text sits in the page, if it's entirely inside one replaceable text node.
  function locate(run, start, raw) {
    let offset = 0;
    for (const { text, node } of run) {
      if (start < offset + text.length) {
        return node && start + raw.length <= offset + text.length ? { node, start: start - offset, raw } : null;
      }
      offset += text.length;
    }
    return null;
  }

  function hasTranslation(run, start, end) {
    let offset = 0;
    return run.some(({ text, translated }) => {
      const overlaps = offset < end && offset + text.length > start;
      offset += text.length;
      return translated && overlaps;
    });
  }

  // Everyday words to try swapping, for a sentence that can't be swapped whole.
  function pickWords(run, start, raw) {
    if (!settings.words || LANGUAGES[settings.language].noWords) return [];
    if (raw.length > MAX_WORD_SENTENCE_CHARS || raw.includes('\uFFFC')) return [];
    return swappableWords(raw)
      .map(({ word, index, noun }) => ({ word, noun, place: locate(run, start + index, word) }))
      .filter(({ place }) => place)
      .sort((a, b) => hashOf(raw + a.word) - hashOf(raw + b.word))
      .slice(0, MAX_WORD_TRIES);
  }

  // Returns { clean, place } for whole sentences and { clean, words } for single words.
  function pickSentences(block) {
    const picked = [];
    for (const run of textRuns(block)) {
      const fullText = run.map((piece) => piece.text).join('');
      if (fullText.length > MAX_RUN_CHARS) continue;
      for (const sentence of sentencesIn(fullText)) {
        const raw = sentence.text.trim();
        if (raw.length > MAX_SENTENCE_CHARS) continue;
        const start = sentence.start + sentence.text.indexOf(raw);
        const clean = raw.replace(/\s+/g, ' ');
        if (!isChosen(clean) || hasTranslation(run, start, start + raw.length)) continue;

        const place = suitsLevel(clean, usableLevel(settings)) && locate(run, start, raw);
        if (place) {
          picked.push({ clean, place });
        } else {
          const words = pickWords(run, start, raw);
          if (words.length) picked.push({ clean, words });
        }
      }
    }
    return picked;
  }

  // ---- Swapping text ----

  const originals = new WeakMap(); // span -> { english, translation, language }

  function swapIn({ node, start, raw }, translation) {
    // The page may have changed while we waited for the translation.
    if (!node.isConnected || node.data.slice(start, start + raw.length) !== raw) return;
    // The page's own text node stays where it is, so frameworks don't lose track of it.
    node.splitText(start + raw.length);
    const sentence = node.splitText(start);
    const span = document.createElement('span');
    span.className = MARK;
    span.lang = settings.language;
    span.tabIndex = 0;
    span.textContent = translation;
    originals.set(span, { english: raw, translation, language: settings.language });
    sentence.replaceWith(span);
  }

  function toggle(span) {
    const { english, translation, language } = originals.get(span);
    const showEnglish = !span.classList.contains('sprinkle-translate-original');
    span.textContent = showEnglish ? english : translation;
    span.lang = showEnglish ? 'en' : language;
    span.classList.toggle('sprinkle-translate-original', showEnglish);
  }

  function restoreAll() {
    for (const span of document.querySelectorAll(`.${MARK}`)) {
      if (originals.has(span)) span.replaceWith(originals.get(span).english);
    }
  }

  function onActivate(event) {
    const span = event.target.closest?.(`.${MARK}`);
    if (!span || !originals.has(span)) return;
    if (event.type === 'keydown' && event.key !== 'Enter') return;
    if (event.type === 'click' && !getSelection().isCollapsed) return; // selecting text
    event.preventDefault();
    event.stopPropagation();
    toggle(span);
  }
  document.addEventListener('click', onActivate, true);
  document.addEventListener('keydown', onActivate, true);

  // ---- Following the page ----

  // One sentence at a time, so each appears as soon as it's ready.
  async function translateBlock(block) {
    const startedIn = generation;
    const tried = new Set();
    while (true) {
      const { top, bottom } = block.getBoundingClientRect();
      if (bottom < -MARGIN || top > innerHeight + MARGIN) {
        nearView.observe(block); // scrolled past: carry on if it comes back
        return;
      }
      // Each swap moves the text around, so look again every time.
      const left = pickSentences(block).filter(({ clean }) => !tried.has(clean));
      const next = left.find(({ place }) => place) ?? left[0]; // whole sentences first
      if (!next) return;
      const text = next.clean;
      tried.add(text);

      let reply;
      try {
        reply = await chrome.runtime.sendMessage({
          type: 'translate',
          language: settings.language,
          engine: settings.engine,
          texts: [text],
          words: next.words?.map(({ word, noun }) => ({ word, noun })),
        });
      } catch {
        return; // the extension was reloaded or removed
      }
      if (startedIn !== generation || !reply?.translations) return;
      // Last to first, so earlier positions in the same text node stay correct.
      for (const { clean, place, words } of pickSentences(block).reverse()) {
        if (clean !== text) continue;
        if (place) swapIn(place, reply.translations[0]);
        const match = words?.find(({ word }) => word === reply.match?.word);
        if (match) swapIn(match.place, reply.match.translation);
      }
    }
  }

  // Blocks on screen or about to be. Ones scrolled past before their turn are dropped,
  // and picked up again if they come back.
  const waiting = new Set();
  const nearView = new IntersectionObserver((entries) => {
    for (const { isIntersecting, target } of entries) {
      if (isIntersecting) waiting.add(target);
      else waiting.delete(target);
    }
    translateWaiting();
  }, { rootMargin: `${MARGIN}px` });

  // What's on screen comes first, from the top down.
  function nextBlock() {
    let best = null;
    for (const block of waiting) {
      const { top, bottom } = block.getBoundingClientRect();
      const offScreen = bottom < 0 || top > innerHeight;
      if (!best || offScreen < best.offScreen || (offScreen === best.offScreen && top < best.top)) {
        best = { block, offScreen, top };
      }
    }
    return best.block;
  }

  let working = false;
  async function translateWaiting() {
    if (working) return;
    working = true;
    try {
      while (waiting.size) {
        const block = nextBlock();
        waiting.delete(block);
        nearView.unobserve(block);
        await translateBlock(block);
      }
    } finally {
      working = false; // even after an error, so one bad block can't stop the rest
    }
  }

  function watchBlocks(root) {
    const blocks = new Set();
    const blockOf = new Map();
    const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
    for (let node = walker.nextNode(); node; node = walker.nextNode()) {
      if (!node.data.trim()) continue;
      let el = node.parentElement;
      if (!el) continue;
      if (!blockOf.has(el)) {
        let block = el;
        while (block.parentElement && isInline(displayOf(block))) block = block.parentElement;
        blockOf.set(el, block);
      }
      blocks.add(blockOf.get(el));
    }
    for (const block of blocks) {
      if (!block.isContentEditable && !block.closest(`${SKIP},${LINK}`)) nearView.observe(block);
    }
  }

  const added = new Set();
  let timer = null;
  const pageChanges = new MutationObserver((mutations) => {
    for (const { addedNodes, target } of mutations) {
      for (const node of addedNodes) {
        if (node.nodeType === Node.ELEMENT_NODE && !node.classList.contains(MARK)) added.add(node);
        else if (node.nodeType === Node.TEXT_NODE && !target.classList?.contains(MARK)) added.add(target);
      }
    }
    if (!added.size || timer) return;
    timer = setTimeout(() => {
      timer = null;
      const roots = [...added].filter((node) => node.isConnected);
      added.clear();
      roots.forEach(watchBlocks);
    }, 500);
  });

  async function pageIsEnglish() {
    const sample = document.body.innerText.slice(0, 5000);
    const { isReliable, languages } = await chrome.i18n.detectLanguage(sample);
    if (isReliable && languages.length) return languages[0].language.startsWith('en');
    return /^en\b/i.test(document.documentElement.lang);
  }

  async function start() {
    const current = ++generation;
    pageChanges.disconnect();
    nearView.disconnect();
    waiting.clear();
    clearTimeout(timer);
    timer = null;
    added.clear();
    restoreAll();

    const stored = await chrome.storage.local.get(DEFAULT_SETTINGS);
    if (current !== generation) return;
    settings = stored;
    if (!settings.enabled || settings.disabledSites.includes(location.hostname)) return;
    if (!document.body || !(await pageIsEnglish()) || current !== generation) return;

    watchBlocks(document.body);
    pageChanges.observe(document.body, { childList: true, subtree: true });
  }

  chrome.storage.onChanged.addListener(start); // settings changed, or setup finished
  start();
})();
