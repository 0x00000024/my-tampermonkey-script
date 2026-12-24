'use strict';

const assert = require('node:assert/strict');
const {describe, it} = require('node:test');
const {ISO_TIMESTAMP, loadUserscript} = require('../helpers/userscript-harness');

const SCRIPT = 'chatgpt/js/chatgpt.user.js';
const PROMPT = 'Reply with only the word pineapple';
const QUERY_URL = `https://chatgpt.com/?q=${encodeURIComponent(PROMPT)}`;

/**
 * Builds a page with a composer and a send button. The button records the
 * composer text at each click and, when acceptClicks is set, clears the
 * composer the way ChatGPT does once it accepts a prompt.
 * @param {string} composerHtml
 * @param {string=} buttonHtml
 * @return {string}
 */
function page(composerHtml,
    buttonHtml = '<button type="button" id="composer-submit-button">Send' +
        '</button>') {
  return `<!doctype html><html><body><form>${composerHtml}${buttonHtml}` +
      '</form></body></html>';
}

/**
 * Wires the send button to record clicks (and optionally accept them).
 * @param {!Document} document
 * @param {boolean} acceptClicks
 * @return {!Array<string>} Composer text seen at each click.
 */
function watchSend(document, acceptClicks) {
  const clicks = [];
  const composer = document.querySelector('textarea, [contenteditable]');
  const button = document.querySelector('button');
  if (!button) return clicks;
  button.addEventListener('click', (event) => {
    event.preventDefault();
    const text = 'value' in composer ? composer.value : composer.textContent;
    clicks.push(text);
    if (!acceptClicks) return;
    if ('value' in composer) {
      composer.value = '';
    } else {
      composer.textContent = '';
    }
  });
  return clicks;
}

/**
 * Loads the script after page load with the send button already watched, so
 * even a click in the very first polling step is recorded.
 * @param {string} html
 * @param {!Object=} options Extra loadUserscript options.
 * @param {boolean=} acceptClicks Whether the page clears the composer on send.
 */
async function run(html, options = {}, acceptClicks = true) {
  let clicks = [];
  const result = await loadUserscript(SCRIPT, {
    url: QUERY_URL,
    html,
    runAfterLoad: true,
    prepare: (window) => {
      clicks = watchSend(window.document, acceptClicks);
    },
    ...options,
  });
  return {...result, clicks};
}

describe('ChatGPT auto-run userscript', () => {
  it('exits without polling when the URL has no prompt', async () => {
    const {clock, lines} = await loadUserscript(SCRIPT,
        {url: 'https://chatgpt.com/', html: page('<textarea></textarea>')});
    assert.ok(lines().some((line) => line.includes('No ?q= or ?prompt=')));
    assert.equal(clock.pending(), 0);
  });

  it('reads ?prompt= from the original navigation URL', async () => {
    const {lines} = await loadUserscript(SCRIPT, {
      url: 'https://chatgpt.com/',
      html: page('<textarea id="mobile-composer-prompt"></textarea>'),
      navigationEntries: [{name: 'https://chatgpt.com/?prompt=from%20nav'}],
    });
    assert.ok(lines().some(
        (line) => line.includes('Script initialized with query: from nav')));
  });

  it('logs with an ISO 8601 timestamp and its name', async () => {
    const {logs} = await loadUserscript(SCRIPT,
        {url: 'https://chatgpt.com/', html: page('<textarea></textarea>')});
    assert.match(String(logs[0].args[0]), ISO_TIMESTAMP);
    assert.match(String(logs[0].args[0]), /\[ChatGPT Auto-Run\]$/);
  });

  it('fills the logged-out textarea with the native setter and sends once',
      async () => {
        const html = page('<textarea id="mobile-composer-prompt"></textarea>');
        const {clock, lines, execCommandCalls, clicks} =
            await run(html, {execCommand: 'unsupported'});
        await clock.advance(10000);
        assert.deepEqual(clicks, [PROMPT]);
        assert.ok(execCommandCalls.some((call) => call.command === 'insertText'));
        assert.ok(lines().some(
            (line) => line.includes('Composer cleared after send')));
      });

  it('types into the logged-in ProseMirror editor and sends', async () => {
    const html = page(
        '<div id="prompt-textarea" contenteditable="true" tabindex="0"></div>',
        '<button type="button" data-testid="send-button">Send</button>');
    const {clock, clicks} = await run(html);
    await clock.advance(10000);
    assert.deepEqual(clicks, [PROMPT]);
  });

  it('starts at once when injected after the page has loaded', async () => {
    const html = page('<textarea id="mobile-composer-prompt"></textarea>');
    const {lines} = await run(html);
    assert.ok(lines().some((line) => line.includes('Starting auto-run loop')));
  });

  it('does not type a prompt ChatGPT already prefilled', async () => {
    const html = page(
        `<textarea id="mobile-composer-prompt">${PROMPT}</textarea>`);
    const {clock, execCommandCalls, clicks} = await run(html);
    await clock.advance(10000);
    assert.deepEqual(clicks, [PROMPT]);
    assert.equal(execCommandCalls.length, 0);
  });

  it('stops when ChatGPT has already sent the prompt itself', async () => {
    const html = page('<textarea id="mobile-composer-prompt"></textarea>') +
        '<div data-message-author-role="user">sent</div>';
    const {clock, lines, clicks} = await run(html);
    await clock.advance(10000);
    assert.deepEqual(clicks, []);
    assert.ok(lines().some((line) => line.includes('already sent the prompt')));
  });

  it('stops on a conversation URL instead of sending again', async () => {
    const html = page('<textarea id="mobile-composer-prompt"></textarea>');
    const {clock, lines, clicks} = await run(html,
        {url: `https://chatgpt.com/c/abc?q=${encodeURIComponent(PROMPT)}`});
    await clock.advance(10000);
    assert.deepEqual(clicks, []);
    assert.ok(lines().some((line) => line.includes('already sent the prompt')));
  });

  for (const attribute of ['disabled', 'aria-disabled="true"']) {
    it(`waits while the send button is ${attribute}`, async () => {
      const html = page('<textarea id="mobile-composer-prompt"></textarea>',
          `<button type="button" id="composer-submit-button" ${attribute}>` +
              'Send</button>');
      const {document, clock, lines, clicks} = await run(html);
      await clock.advance(5000);
      assert.deepEqual(clicks, []);
      assert.ok(lines().some((line) => line.includes('missing or disabled')));
      const button = document.querySelector('button');
      button.disabled = false;
      button.removeAttribute('aria-disabled');
      await clock.advance(2000);
      assert.deepEqual(clicks, [PROMPT]);
    });
  }

  it('gives up after three swallowed send clicks', async () => {
    const html = page('<textarea id="mobile-composer-prompt"></textarea>');
    const {clock, lines, clicks} = await run(html, {}, false);
    await clock.advance(25000);
    assert.equal(clicks.length, 3);
    assert.ok(lines().some((line) => line.includes('Clicked send 3 times')));
  });

  it('gives up after 30 s when no composer appears', async () => {
    const {clock, lines} =
        await run('<!doctype html><html><body></body></html>');
    await clock.advance(31000);
    assert.ok(lines().some((line) => line.includes('Gave up after timeout')));
    assert.ok(lines().some((line) => line.includes('Composer not found yet')));
  });

  const composers = [
    '<textarea id="prompt-textarea"></textarea>',
    '<textarea name="prompt"></textarea>',
    '<textarea data-testid="chat-input"></textarea>',
    '<div class="ProseMirror" contenteditable="true" tabindex="0"></div>',
    '<div contenteditable="true" role="textbox" tabindex="0"></div>',
  ];
  for (const composer of composers) {
    it(`finds the composer ${composer.slice(0, 45)}…`, async () => {
      const {clock, clicks} =
          await run(page(composer));
      await clock.advance(10000);
      assert.deepEqual(clicks, [PROMPT]);
    });
  }

  const buttons = [
    '<button type="submit">Send</button>',
    '<button type="button" aria-label="Send prompt">↑</button>',
    '<button type="button" aria-label="메시지 보내기">↑</button>',
  ];
  for (const button of buttons) {
    it(`finds the send button ${button.slice(0, 45)}…`, async () => {
      const {clock, clicks} =
          await run(
          page('<textarea id="mobile-composer-prompt"></textarea>', button));
      await clock.advance(10000);
      assert.deepEqual(clicks, [PROMPT]);
    });
  }
});
