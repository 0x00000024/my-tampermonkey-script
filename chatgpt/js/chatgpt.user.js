// ==UserScript==
// @name         ChatGPT Auto-Run from ?q=
// @namespace    http://tampermonkey.net/
// @version      2.0.0
// @description  Auto-fill and auto-send ChatGPT prompt when URL has ?q= or ?prompt=
// @author       you
// @match        https://chatgpt.com/*
// @match        https://chat.openai.com/*
// @grant        none
// @run-at       document-start
// @updateURL    https://raw.githubusercontent.com/0x00000024/my-tampermonkey-script/main/chatgpt/js/chatgpt.user.js
// @downloadURL  https://raw.githubusercontent.com/0x00000024/my-tampermonkey-script/main/chatgpt/js/chatgpt.user.js
// ==/UserScript==

// 0.3: ChatGPT now strips ?q= from the URL during startup (so a document-idle
// script saw no query and exited), and the composer is a ProseMirror
// contenteditable <div> rather than a <textarea>. Read the query at
// document-start (falling back to the original navigation URL), and target the
// contenteditable composer and its form's submit button.
//
// 1.2: Logged out, ChatGPT shows a plain <textarea id="mobile-composer-prompt">
// instead of the ProseMirror editor, so the script never found a composer.
// Also stop once ChatGPT has sent the prompt itself (it does that for ?q= when
// logged out), so the prompt is never typed and sent a second time.

(() => {
  'use strict';

  /** How long to keep trying before giving up. */
  const MAX_TIME_MS = 30000;
  /** Delay between attempts. */
  const POLL_INTERVAL_MS = 300;
  /** Time to let ChatGPT's own ?q= prefill land before typing the prompt. */
  const PREFILL_GRACE_MS = 1500;
  /** Delay before checking whether a send click was accepted. */
  const SEND_RECHECK_MS = 3000;
  /** Send clicks allowed before giving up on a swallowed click. */
  const MAX_SEND_CLICKS = 3;

  // Page code wraps console.log after startup; bind it at document-start so
  // logs go straight to DevTools.
  const nativeLog = console.log.bind(console);

  /**
   * Logs with an ISO 8601 timestamp and the script name.
   * @param {...*} args Values to log.
   */
  function log(...args) {
    nativeLog(`[${new Date().toISOString()}][ChatGPT Auto-Run]`, ...args);
  }

  /**
   * Reads the prompt from ?q= or ?prompt=. ChatGPT rewrites the URL with
   * history.replaceState during startup, so fall back to the original
   * navigation URL.
   * @return {?string} The prompt, or null when there is none.
   */
  function readQuery() {
    const params = new URL(window.location.href).searchParams;
    const fromUrl = params.get('q') || params.get('prompt');
    if (fromUrl) return fromUrl;
    const navigation = performance.getEntriesByType('navigation')[0];
    if (!navigation || !navigation.name) return null;
    const original = new URL(navigation.name).searchParams;
    return original.get('q') || original.get('prompt');
  }

  const query = readQuery();
  if (!query) {
    log('No ?q= or ?prompt= parameter found, exiting.');
    return;
  }
  log('Script initialized with query:', query);

  /**
   * Collapses runs of whitespace so editor line breaks don't break comparisons.
   * @param {?string} text
   * @return {string}
   */
  const normalizeWhitespace =
      (text) => (text || '').replace(/\s+/g, ' ').trim();

  const startedAt = Date.now();
  let attempts = 0;
  let composerSeenAt = 0;
  let sendClicks = 0;

  /**
   * Finds the prompt composer: the ProseMirror editor when logged in, a plain
   * textarea when logged out, and older selectors as fallbacks.
   * @return {?HTMLElement}
   */
  function findComposer() {
    return (
      document.querySelector('#prompt-textarea[contenteditable="true"]') ||
      document.querySelector('div.ProseMirror[contenteditable="true"]') ||
      document.querySelector('form [contenteditable="true"][role="textbox"]') ||
      document.querySelector('textarea#prompt-textarea') ||
      document.querySelector('textarea#mobile-composer-prompt') ||
      document.querySelector('form textarea[name="prompt"]') ||
      document.querySelector('textarea[data-testid="chat-input"]')
    );
  }

  /**
   * @param {!HTMLElement} composer
   * @return {string} The composer's current text.
   */
  function composerText(composer) {
    return composer.tagName === 'TEXTAREA' ?
        composer.value :
        composer.innerText;
  }

  /**
   * Finds the send button, preferring the composer's own form.
   * @param {!HTMLElement} composer
   * @return {?HTMLButtonElement}
   */
  function findSendButton(composer) {
    const form = composer.closest('form') || document;
    return (
      document.getElementById('composer-submit-button') ||
      form.querySelector('button[data-testid="send-button"]') ||
      form.querySelector('button[type="submit"]') ||
      form.querySelector(
          'button[aria-label="Send"], button[aria-label="Send prompt"], ' +
          'button[aria-label*="보내기"]')
    );
  }

  /**
   * True once a prompt has gone out: a user message is on screen, or ChatGPT
   * moved to a conversation URL (/c/<id>, or /uc/<id> when logged out).
   * @return {boolean}
   */
  function alreadySent() {
    return (
      !!document.querySelector('[data-message-author-role="user"]') ||
      /^\/(c|uc)\//.test(window.location.pathname)
    );
  }

  /**
   * Replaces the composer's text with the prompt. execCommand goes through the
   * editor's own input handling, so React/ProseMirror state and the send
   * button update; a plain textarea falls back to the native value setter.
   * @param {!HTMLElement} composer
   */
  function fillComposer(composer) {
    log('Filling composer with query…');
    composer.focus();
    document.execCommand('selectAll', false, null);
    const inserted = document.execCommand('insertText', false, query);
    log('execCommand("insertText") result:', inserted);
    if (!inserted && composer.tagName === 'TEXTAREA') {
      const valueSetter = Object.getOwnPropertyDescriptor(
          HTMLTextAreaElement.prototype, 'value').set;
      valueSetter.call(composer, query);
      composer.dispatchEvent(new Event('input', {bubbles: true}));
    }
  }

  /** One polling step: find the composer, fill it, then click send. */
  function trySend() {
    attempts++;

    if (Date.now() - startedAt > MAX_TIME_MS) {
      log('Gave up after timeout. Total attempts:', attempts);
      return;
    }

    const composer = findComposer();
    if (!composer) {
      if (attempts === 1) log('Composer not found yet, will keep polling…');
      setTimeout(trySend, POLL_INTERVAL_MS);
      return;
    }
    if (!composerSeenAt) {
      composerSeenAt = Date.now();
      log('Found composer element:', composer);
    }

    const current = normalizeWhitespace(composerText(composer));
    if (current !== normalizeWhitespace(query)) {
      if (sendClicks > 0 && !current) {
        log('Composer cleared after send — done.');
        return;
      }
      if (alreadySent()) {
        log('ChatGPT already sent the prompt itself — done.');
        return;
      }
      if (!current && Date.now() - composerSeenAt < PREFILL_GRACE_MS) {
        // ChatGPT usually prefills ?q= itself; wait so it isn't typed twice.
        setTimeout(trySend, POLL_INTERVAL_MS);
        return;
      }
      fillComposer(composer);
      setTimeout(trySend, POLL_INTERVAL_MS);
      return;
    }

    const sendButton = findSendButton(composer);
    if (!sendButton || sendButton.disabled ||
        sendButton.getAttribute('aria-disabled') === 'true') {
      if (attempts % 10 === 1) {
        log('Send button missing or disabled; waiting…');
      }
      setTimeout(trySend, POLL_INTERVAL_MS);
      return;
    }

    if (sendClicks >= MAX_SEND_CLICKS) {
      log('Clicked send 3 times but the prompt is still in the composer; ' +
          'giving up.');
      return;
    }
    sendClicks++;
    log('Clicking send button now:', sendButton);
    sendButton.click();
    // ChatGPT clears the composer as soon as it accepts a prompt; if the text
    // is still there (click swallowed during hydration), the next step clicks
    // again.
    setTimeout(trySend, SEND_RECHECK_MS);
  }

  /** Starts polling once the page has loaded. */
  function startLoop() {
    log('Starting auto-run loop…');
    trySend();
  }

  if (document.readyState === 'complete') {
    startLoop();
  } else {
    window.addEventListener('load', startLoop);
  }
})();
