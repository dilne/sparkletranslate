// Loads the real extension in Chrome. Uses Welsh, because its model comes with the
// extension, so nothing has to be downloaded.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createServer } from 'node:http';
import { after, before, beforeEach, test } from 'node:test';
import { fileURLToPath } from 'node:url';
import puppeteer from 'puppeteer-core';

const fixture = readFileSync(new URL('fixture.html', import.meta.url));
const SENTENCE = '.sprinkle-translate-sentence';
const SETTINGS = { enabled: true, language: 'cy', level: 'beginner', percent: 100, words: true, disabledSites: [] };

let server, browser, extensionUrl, popup, page;

const saveSettings = (settings) => popup.evaluate((s) => chrome.storage.local.set(s), settings);
const translated = (within = 'body') =>
  page.$$eval(`${within} ${SENTENCE}`, (spans) => spans.map((span) => ({ lang: span.lang, text: span.textContent })));
const waitForTranslations = (count, within = 'body') =>
  page.waitForFunction((selector, n) => document.querySelectorAll(selector).length === n,
    { timeout: 30000, polling: 100 }, `${within} ${SENTENCE}`, count);
const addParagraph = (id, text) => page.evaluate((id, text) => {
  const p = Object.assign(document.createElement('p'), { id, textContent: text });
  document.querySelector('#plain').after(p);
}, id, text);

before(async () => {
  server = createServer((request, response) => {
    response.setHeader('content-type', 'text/html; charset=utf-8');
    response.end(fixture);
  });
  await new Promise((resolve) => server.listen(0, resolve));

  browser = await puppeteer.launch({
    channel: 'chrome',
    headless: process.env.HEADED !== '1',
    pipe: true,
    enableExtensions: [fileURLToPath(new URL('../extension', import.meta.url))],
  });
  const worker = await browser.waitForTarget((target) => target.url().endsWith('/background.js'));
  extensionUrl = new URL('.', worker.url()).href;
  popup = await browser.newPage();
  await popup.goto(`${extensionUrl}popup.html`);
});

after(async () => {
  await browser?.close();
  server?.close();
});

beforeEach(async () => {
  await saveSettings(SETTINGS);
  await page?.close();
  page = await browser.newPage();
  await page.goto(`http://localhost:${server.address().port}/`);
  await page.bringToFront();
  await waitForTranslations(2);
});

test('translates simple sentences and leaves everything else alone', async () => {
  const [first, second] = await translated('#plain');
  assert.deepEqual(first, { lang: 'cy', text: "Mae'r tŷ yn fawr iawn." });
  assert.equal(second.lang, 'cy');
  assert.match(await page.$eval('#plain', (p) => p.textContent), /Notwithstanding prior jurisprudence/);
  assert.deepEqual(await translated('.untouched'), []);
});

test('clicking switches to English and back', async () => {
  const before = await translated();
  await page.click(SENTENCE);
  assert.deepEqual((await translated())[0], { lang: 'en', text: 'The house is very big.' });
  await page.click(SENTENCE);
  assert.deepEqual(await translated(), before);
});

test('translates text that is added later', async () => {
  await addParagraph('later', 'The train is late today.');
  await waitForTranslations(1, '#later');
});

test('translates text once it is scrolled to', async () => {
  assert.deepEqual(await translated('#far'), []);
  await page.$eval('#far', (p) => p.scrollIntoView());
  await waitForTranslations(1, '#far');
});

test('turning it off puts the English back', async () => {
  const english = 'The house is very big. Notwithstanding prior jurisprudence, the committee deliberated ' +
    'extensively. I like coffee in the morning.';
  for (const off of [{ enabled: false }, { disabledSites: ['localhost'] }]) {
    await saveSettings(off);
    await waitForTranslations(0);
    assert.equal(await page.$eval('#plain', (p) => p.textContent), english);
    await saveSettings(SETTINGS);
    await waitForTranslations(2);
  }
});

test('code in the text is never run or turned into page elements', async () => {
  await addParagraph('code', 'The <b>house</b> is very big. The <script>go</script> dog is very small.');
  await waitForTranslations(2, '#code');
  assert.equal(await page.$$eval('#code b, #code script', (found) => found.length), 0);
});

test('refuses very long text', async () => {
  const reply = await popup.evaluate((text) =>
    chrome.runtime.sendMessage({ type: 'translate', language: 'cy', engine: 'opus', texts: [text] }),
  `The ${'abc'.repeat(7000)} is good.`);
  assert.match(reply.error, /too long/);
});

test('swaps one word in a sentence that is too hard to translate whole', async () => {
  // Spanish needs a download, so stand in for its translator.
  const target = await browser.waitForTarget((t) => t.url().endsWith('/offscreen.html'));
  const offscreen = await target.asPage();
  await offscreen.evaluate(() => {
    const fake = {
      'Notwithstanding prior jurisprudence, the old house remained standing beside the bank.':
        'No obstante la jurisprudencia previa, la antigua casa seguía en pie en la orilla.',
      house: 'casa', bank: 'banco', old: 'viejo',
    };
    globalThis.isOpusReady = async () => true;
    engines.opus = async (text) => fake[text] ?? 'nada';
  });
  await saveSettings({ language: 'es', engine: 'opus', level: 'beginner' });
  await page.evaluate(() => {
    const p = Object.assign(document.createElement('p'), { id: 'hard' });
    p.innerHTML = 'Notwithstanding <a href="#x">prior jurisprudence</a>, the old house remained <b>standing</b> beside the bank.';
    document.querySelector('#plain').after(p);
  });
  await waitForTranslations(1, '#hard');
  assert.deepEqual(await translated('#hard'), [{ lang: 'es', text: 'casa' }]);
  await page.click(`#hard ${SENTENCE}`);
  assert.deepEqual(await translated('#hard'), [{ lang: 'en', text: 'house' }]);

  await saveSettings({ words: false });
  await waitForTranslations(0, '#hard');
  await new Promise((resolve) => setTimeout(resolve, 1000));
  assert.deepEqual(await translated('#hard'), []);
});

test('the popup shows the right choices for each language', async () => {
  await popup.goto(`${extensionUrl}popup.html`);
  const level = () => popup.$eval('#level', (select) => [select.value, select.disabled]);
  assert.equal(await popup.$eval('#language', (select) => select.value), 'cy');
  assert.deepEqual(await level(), ['beginner', true]);
  assert.equal(await popup.$eval('#words', (box) => box.disabled), true);
  assert.equal(await popup.$eval('#setup', (button) => button.hidden), true);

  await popup.select('#language', 'es');
  assert.deepEqual(await level(), ['beginner', false]);
  await popup.waitForFunction(() => !document.querySelector('#setup').hidden); // not downloaded yet
});
