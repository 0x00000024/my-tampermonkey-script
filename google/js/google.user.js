// ==UserScript==
// @name         Google
// @namespace    http://tampermonkey.net/
// @version      1.1.0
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

(function() {
    'use strict';

    // Log with an ISO 8601 timestamp so script events line up with page logs.
    function log(message) {
        console.debug(`[${new Date().toISOString()}][Google] ${message}`);
    }

    const cssURL = 'https://raw.githubusercontent.com/0x00000024/my-tampermonkey-script/main/google/build/stylesheets/google.css';

    log('start: add CSS');

    GM_xmlhttpRequest({
        method: "GET",
        url: cssURL,
        onload: function(response) {
            GM_addStyle(response.responseText);
            log('done: add CSS');
        }
    });
})();
