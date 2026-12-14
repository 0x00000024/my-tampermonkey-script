// ==UserScript==
// @name         ChatGPT Auto-Run from ?q=
// @namespace    http://tampermonkey.net/
// @version      1.2.0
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

(function () {
  'use strict';

  // --- Config ---
  const MAX_TIME = 30000;      // how long we keep trying (ms)
  const INTERVAL = 300;        // interval between attempts (ms)
  const PREFILL_GRACE = 1500;  // give ChatGPT's own ?q= prefill this long before we type

  // --- Helpers ---
  // console.log gets wrapped by page code after startup; bind it at document-start so logs go straight to DevTools.
  const nativeLog = console.log.bind(console);
  function log(...args) {
    nativeLog(`[${new Date().toISOString()}][ChatGPT Auto-Run]`, ...args);
  }

  function readQuery() {
    const params = new URL(window.location.href).searchParams;
    let q = params.get('q') || params.get('prompt');
    if (q) return q;
    // ChatGPT rewrites the URL via history.replaceState; the navigation entry keeps the original.
    const nav = performance.getEntriesByType('navigation')[0];
    if (nav && nav.name) {
      const orig = new URL(nav.name).searchParams;
      q = orig.get('q') || orig.get('prompt');
    }
    return q;
  }

  const query = readQuery();

  if (!query) {
    log('No ?q= or ?prompt= parameter found, exiting.');
    return;
  }

  log('Script initialized with query:', query);

  const norm = (s) => (s || '').replace(/\s+/g, ' ').trim();
  const start = Date.now();
  let attempts = 0;
  let composerSeenAt = 0;
  let clicks = 0;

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

  function composerText(el) {
    return el.tagName === 'TEXTAREA' ? el.value : el.innerText;
  }

  function findSendButton(composer) {
    const form = composer.closest('form') || document;
    return (
      document.getElementById('composer-submit-button') ||
      form.querySelector("button[data-testid='send-button']") ||
      form.querySelector("button[type='submit']") ||
      form.querySelector("button[aria-label='Send'], button[aria-label='Send prompt'], button[aria-label*='보내기']")
    );
  }

  // True once a prompt has gone out: a user message is on screen, or ChatGPT
  // moved to a conversation URL (/c/<id>, or /uc/<id> when logged out).
  function alreadySent() {
    return (
      !!document.querySelector('[data-message-author-role="user"]') ||
      /^\/(c|uc)\//.test(window.location.pathname)
    );
  }

  function fillComposer(composer) {
    log('Filling composer with query…');
    composer.focus();
    // Replace any leftover draft; execCommand goes through the editor's input
    // handling, so React/ProseMirror state (and the send button) update.
    document.execCommand('selectAll', false, null);
    const ok = document.execCommand('insertText', false, query);
    log('execCommand("insertText") result:', ok);
    if (!ok && composer.tagName === 'TEXTAREA') {
      const setter = Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, 'value').set;
      setter.call(composer, query);
      composer.dispatchEvent(new Event('input', { bubbles: true }));
    }
  }

  function trySend() {
    attempts++;

    if (Date.now() - start > MAX_TIME) {
      log('Gave up after timeout. Total attempts:', attempts);
      return;
    }

    const composer = findComposer();
    if (!composer) {
      if (attempts === 1) log('Composer not found yet, will keep polling…');
      setTimeout(trySend, INTERVAL);
      return;
    }
    if (!composerSeenAt) {
      composerSeenAt = Date.now();
      log('Found composer element:', composer);
    }

    const current = norm(composerText(composer));
    if (current !== norm(query)) {
      if (clicks > 0 && !current) {
        log('Composer cleared after send — done.');
        return;
      }
      if (alreadySent()) {
        log('ChatGPT already sent the prompt itself — done.');
        return;
      }
      if (!current && Date.now() - composerSeenAt < PREFILL_GRACE) {
        // ChatGPT usually prefills ?q= itself; wait for it to avoid typing it twice.
        setTimeout(trySend, INTERVAL);
        return;
      }
      fillComposer(composer);
      setTimeout(trySend, INTERVAL);
      return;
    }

    const sendButton = findSendButton(composer);
    if (!sendButton || sendButton.disabled || sendButton.getAttribute('aria-disabled') === 'true') {
      if (attempts % 10 === 1) log('Send button missing or disabled; waiting…');
      setTimeout(trySend, INTERVAL);
      return;
    }

    if (clicks >= 3) {
      log('Clicked send 3 times but the prompt is still in the composer; giving up.');
      return;
    }
    clicks++;
    log('Clicking send button now:', sendButton);
    sendButton.click();
    // Re-check: if the composer still holds the prompt (click swallowed during hydration), click again.
    // ChatGPT clears the composer as soon as it accepts a prompt, even before the network round-trip.
    setTimeout(trySend, 3000);
  }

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
