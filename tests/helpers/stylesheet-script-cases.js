'use strict';

/**
 * Shared tests for the scripts that only fetch a stylesheet from main and
 * inject it (Google, dict.cn, Vocabulary.com). Each site's test file calls
 * describeStylesheetScript with its own paths and a page URL it matches.
 */

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const {describe, it} = require('node:test');
const sass = require('sass');
const {ISO_TIMESTAMP, ROOT, loadUserscript, parseMetadata, readRepoFile} =
    require('./userscript-harness');

const RAW_MAIN =
    'https://raw.githubusercontent.com/0x00000024/my-tampermonkey-script/main/';

/**
 * @param {{
 *   site: string,
 *   scriptName: string,
 *   pageUrl: string,
 * }} config
 */
function describeStylesheetScript({site, scriptName, pageUrl}) {
  const scriptPath = `${site}/js/${site}.user.js`;
  const cssPath = `${site}/build/stylesheets/${site}.css`;

  /**
   * Runs the script with a fake GM_xmlhttpRequest that answers with the
   * given response (or calls onerror when response is 'error').
   * @param {(!Object|string)} response
   */
  async function run(response) {
    const requests = [];
    const styles = [];
    const page = await loadUserscript(scriptPath, {
      url: pageUrl,
      globals: {
        GM_xmlhttpRequest: (request) => {
          requests.push(request);
          if (response === 'error') {
            request.onerror({status: 0});
          } else {
            request.onload(response);
          }
        },
        GM_addStyle: (css) => styles.push(css),
      },
    });
    return {...page, requests, styles};
  }

  describe(`${scriptName} userscript`, () => {
    it('fetches its compiled stylesheet from main and injects it', async () => {
      const {requests, styles, logs} =
          await run({status: 200, responseText: 'body { margin: 0 }'});
      assert.equal(requests.length, 1);
      assert.equal(requests[0].method, 'GET');
      assert.equal(requests[0].url, RAW_MAIN + cssPath);
      assert.deepEqual(styles, ['body { margin: 0 }']);
      const messages = logs.map((entry) => entry.args.join(' '));
      assert.match(messages[0], ISO_TIMESTAMP);
      assert.ok(messages[0].endsWith(`[${scriptName}] start: add CSS`));
      assert.ok(messages[1].endsWith(`[${scriptName}] done: add CSS`));
      assert.ok(logs.every((entry) => entry.level === 'debug'));
    });

    it('injects nothing and warns when the stylesheet answers non-200',
        async () => {
          const {styles, logs} =
              await run({status: 404, responseText: '404: Not Found'});
          assert.deepEqual(styles, []);
          const warning = logs.find((entry) => entry.level === 'warn');
          assert.ok(warning, 'expected a warning');
          assert.match(warning.args[0], /failed: HTTP 404/);
        });

    it('injects nothing and warns when the request fails', async () => {
      const {styles, logs} = await run('error');
      assert.deepEqual(styles, []);
      const warning = logs.find((entry) => entry.level === 'warn');
      assert.ok(warning, 'expected a warning');
      assert.match(warning.args[0], /failed: could not fetch/);
    });

    it('declares the grants and @connect its request needs', () => {
      const metadata = parseMetadata(readRepoFile(scriptPath));
      assert.deepEqual(metadata.grant.sort(),
          ['GM_addStyle', 'GM_xmlhttpRequest']);
      assert.deepEqual(metadata.connect, ['raw.githubusercontent.com']);
      assert.deepEqual(metadata['run-at'], ['document-start']);
    });

    it('ships a compiled stylesheet that matches its SCSS source', () => {
      const scssPath = path.join(ROOT, site, 'scss', `${site}.scss`);
      const built = fs.readFileSync(path.join(ROOT, cssPath), 'utf8')
          .replace(/\n?\/\*# sourceMappingURL=.*\*\/\s*$/, '')
          .trim();
      assert.ok(built.length > 0, 'compiled CSS is empty');
      assert.equal(built, sass.compile(scssPath).css.trim(),
          'run `yarn build:css` after editing the SCSS');
    });
  });
}

module.exports = {describeStylesheetScript};
