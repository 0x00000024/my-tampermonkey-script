// ==UserScript==
// @name         Google
// @namespace    http://tampermonkey.net/
// @version      2.0.0
// @description  try to take over the world!
// @author       Ethan Yu
// @include      *://*.google*/search*
// @exclude      *://*.google*/search?tbm=shop*
// @icon         https://www.google.com/s2/favicons?domain=google.com
// @grant        GM_xmlhttpRequest
// @grant        GM_addStyle
// @connect      raw.githubusercontent.com
// @run-at       document-start
// @updateURL    https://raw.githubusercontent.com/0x00000024/my-tampermonkey-script/main/google/js/google.user.js
// @downloadURL  https://raw.githubusercontent.com/0x00000024/my-tampermonkey-script/main/google/js/google.user.js
// ==/UserScript==

(() => {
  'use strict';

  const SCRIPT_NAME = 'Google';
  // Fetched from main on every page load, so a CSS fix reaches every install
  // without a script update.
  const CSS_URL =
      'https://raw.githubusercontent.com/0x00000024/my-tampermonkey-script/main/google/build/stylesheets/google.css';

  /**
   * Logs a message with an ISO 8601 timestamp and the script name.
   * @param {string} message
   * @param {string=} level Console method: 'debug' (default) or 'warn'.
   */
  function log(message, level = 'debug') {
    console[level](`[${new Date().toISOString()}][${SCRIPT_NAME}] ${message}`);
  }

  log('start: add CSS');
  GM_xmlhttpRequest({
    method: 'GET',
    url: CSS_URL,
    onload: (response) => {
      if (response.status !== 200) {
        log(`failed: HTTP ${response.status} for ${CSS_URL}`, 'warn');
        return;
      }
      GM_addStyle(response.responseText);
      log('done: add CSS');
    },
    onerror: () => log(`failed: could not fetch ${CSS_URL}`, 'warn'),
  });
})();
