# Sprinkle Translate

A Chrome extension for learning a language. As you browse English pages, it swaps short
sentences for the language you're learning: Spanish, German or Welsh. Click a highlighted
sentence to see the English, and click again to go back.

## Install

1. Open `chrome://extensions` (or `brave://extensions`) and turn on **Developer mode** (top right).
2. Click **Load unpacked** and choose the `extension` folder.
3. In the setup tab that opens, click **Download translator** and wait for it to finish.
   This happens once and can take a few minutes.

Works in desktop Chrome 138 or later, and in Brave using Opus-MT. After changing the code,
press the reload button on the extension's card in `chrome://extensions`, then refresh any
open pages.

## Settings

Click the extension's icon to change:

- **I'm learning**: the language to translate into. Welsh is experimental: it's less accurate, so
  it's limited to Beginner, and it only uses its own model, which comes with the extension.
- **Translator**:
  - **Chrome's own**: the default. Fast, but not available in Brave.
  - **Opus-MT**: a separate model for each language, about 110 MB each, downloaded from
    huggingface.co. Slower (roughly half a second per sentence), and used automatically
    when Chrome's isn't available.
- **My level**: Beginner (up to 10 words, everyday vocabulary, simple grammar),
  Intermediate (up to 15 words) or Advanced (up to 25 words, any vocabulary).
- **Single words in other sentences**: sentences that don't suit your level, or contain links
  or formatting, get one everyday word swapped instead. Not available for Welsh.
- **How many sentences** are changed.
- Whether it's on, for everything or for the current site.

The vocabulary list and level rules are in `extension/levels.js`. A single word is only
swapped if translating the sentence and translating the word by itself give the same word,
so that it has the right meaning (`extension/words.js`).

## Adding a language

Add an entry to `LANGUAGES` in `extension/settings.js`, for example `fr: { name: 'French' }`.
It then appears in the menu, and the menu offers its one-time download when it's selected.
To offer Opus-MT for it too, add an `opus` entry like the ones for Spanish and German.
If there's no ready-made browser version of a model, `tools/convert_model.py` can make one,
as it did for Welsh.

## Tests

With Node 22 or later and Chrome installed:

```
npm install
npm test
```

They also run on GitHub for every push to `main` and every pull request. The browser tests
load the extension in a separate Chrome, and use Welsh because its model is in the repo.
Spanish and German translation isn't tested, as that needs a download. To watch the browser
while they run, set the environment variable `HEADED=1`.

## Limits

- Both translators run on your computer and make mistakes, so don't treat them as a
  grammar reference.
- Sentences containing links, bold text or other formatting are never translated whole.
