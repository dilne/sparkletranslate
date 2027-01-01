// The Translator API doesn't exist in service workers, and in a content script it
// would need a fresh click on every site. So one hidden extension page does the
// translating, and this worker passes requests to it.

let creating = null;

async function ensureOffscreen() {
  const open = await chrome.runtime.getContexts({ contextTypes: ['OFFSCREEN_DOCUMENT'] });
  if (open.length) return;
  creating ??= chrome.offscreen
    .createDocument({
      url: 'offscreen.html',
      reasons: ['DOM_PARSER'],
      justification: 'Runs the built-in Translator API, which needs a document.',
    })
    .finally(() => { creating = null; });
  await creating;
}

chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
  if (message.type !== 'translate') return;
  (async () => {
    try {
      await ensureOffscreen();
      sendResponse(await chrome.runtime.sendMessage({ ...message, type: 'offscreen-translate' }));
    } catch (error) {
      sendResponse({ error: String(error) });
    }
  })();
  return true; // reply is asynchronous
});

chrome.runtime.onInstalled.addListener(({ reason }) => {
  if (reason === 'install') chrome.tabs.create({ url: 'setup.html' });
});
