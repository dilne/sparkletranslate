import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { test } from 'node:test';
import vm from 'node:vm';

const dir = new URL('../extension/', import.meta.url);
const read = (file) => readFileSync(new URL(file, dir), 'utf8');

// The extension's files are plain scripts that share one scope, so load them the same way.
function load({ hasChromeTranslator = true } = {}) {
  const self = hasChromeTranslator ? { Translator: {} } : {};
  return vm.runInNewContext(
    `${read('settings.js')}\n${read('levels.js')}
    ({ LANGUAGES, DEFAULT_SETTINGS, LEVELS, suitsLevel, usableEngine, usableLevel })`,
    { self },
  );
}
const { LANGUAGES, DEFAULT_SETTINGS, LEVELS, suitsLevel, usableLevel } = load();

test('beginner accepts short everyday sentences', () => {
  for (const sentence of [
    'The house is very big.',
    'My brother is a doctor.',
    'Where is the bank?',
    "I don't like this book.",
    'Dr. Smith lives in London.',
    '“The children are playing in the garden.”',
    'Coffee production uses a large volume of water.',
  ]) assert.ok(suitsLevel(sentence, 'beginner'), sentence);
});

test('beginner rejects sentences that are too hard', () => {
  for (const sentence of [
    'You should eat more fruit.', // later grammar
    'Notwithstanding prior jurisprudence, the committee deliberated.', // vocabulary
    'The dog and the cat and the horse are in the big green garden today.', // length
    'The house (and the garden) is big.', // brackets
  ]) assert.ok(!suitsLevel(sentence, 'beginner'), sentence);
});

test('no level accepts things that are not sentences', () => {
  for (const text of ['Our new house', 'and the dog is big.', 'Go home.', 'Miles Kelly Publishing.']) {
    for (const level of Object.keys(LEVELS)) assert.ok(!suitsLevel(text, level), `${level}: ${text}`);
  }
});

test('each level accepts more than the one before', () => {
  const sentence = 'Once brewed, coffee may be served in a variety of ways.';
  assert.ok(!suitsLevel(sentence, 'beginner'));
  assert.ok(suitsLevel(sentence, 'intermediate'));
  assert.ok(suitsLevel(sentence, 'advanced'));
});

test('default settings are valid', () => {
  assert.ok(LANGUAGES[DEFAULT_SETTINGS.language]);
  assert.ok(LEVELS[DEFAULT_SETTINGS.level]);
});

for (const [code, { name, noChrome, onlyLevel, opus }] of Object.entries(LANGUAGES)) {
  test(`${name} is set up properly`, () => {
    assert.ok(name);
    assert.ok(opus || !noChrome, 'needs at least one translator');
    if (onlyLevel) assert.ok(LEVELS[onlyLevel]);
    if (!opus) return;
    if (opus.bundled) {
      for (const file of ['config.json', 'tokenizer.json', 'tokenizer_config.json',
        'onnx/encoder_model_quantized.onnx', 'onnx/decoder_model_merged_quantized.onnx']) {
        assert.ok(existsSync(new URL(`models/${opus.id}/${file}`, dir)), `${code} is missing ${file}`);
      }
    } else {
      assert.match(opus.revision, /^[0-9a-f]{40}$/, 'downloads must be pinned to one revision');
      assert.ok(opus.size);
    }
  });
}

test('uses the chosen translator, or the other one if it is not possible', () => {
  const chrome = load();
  const brave = load({ hasChromeTranslator: false });
  assert.equal(chrome.usableEngine({ engine: 'chrome', language: 'es' }), 'chrome');
  assert.equal(chrome.usableEngine({ engine: 'opus', language: 'es' }), 'opus');
  assert.equal(brave.usableEngine({ engine: 'chrome', language: 'es' }), 'opus');
  assert.equal(chrome.usableEngine({ engine: 'chrome', language: 'cy' }), 'opus');
});

test('Welsh stays on beginner', () => {
  assert.equal(usableLevel({ level: 'advanced', language: 'cy' }), 'beginner');
  assert.equal(usableLevel({ level: 'advanced', language: 'es' }), 'advanced');
});

test('every file the extension refers to exists', () => {
  const manifest = JSON.parse(read('manifest.json'));
  const pages = ['popup.html', 'setup.html', 'offscreen.html'];
  const files = [
    manifest.background.service_worker,
    ...manifest.content_scripts.flatMap(({ js, css }) => [...js, ...css]),
    ...pages,
    ...pages.flatMap((page) => [...read(page).matchAll(/(?:src|href)="([^"]+)"/g)].map((match) => match[1])),
  ];
  for (const file of files) assert.ok(existsSync(new URL(file, dir)), file);
});

test('websites cannot reach into the extension', () => {
  const manifest = JSON.parse(read('manifest.json'));
  assert.equal(manifest.web_accessible_resources, undefined);
  assert.equal(manifest.externally_connectable, undefined);
});
