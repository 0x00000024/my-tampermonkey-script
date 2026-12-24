'use strict';

/**
 * Checks every installable userscript's metadata block: the version
 * Tampermonkey compares for updates, self-pointing update URLs, and the
 * @connect a cross-domain request needs.
 */

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const {describe, it} = require('node:test');
const {ROOT, parseMetadata, readRepoFile} = require('./helpers/userscript-harness');

const RAW_MAIN =
    'https://raw.githubusercontent.com/0x00000024/my-tampermonkey-script/main/';
const SITES = ['chatgpt', 'dict.cn', 'google', 'linkedin', 'time-setting',
  'vocabulary.com'];

describe('userscript metadata', () => {
  it('covers every installable userscript in the repository', () => {
    const found = fs.readdirSync(ROOT)
        .filter((entry) =>
          fs.existsSync(path.join(ROOT, entry, 'js', `${entry}.user.js`)))
        .sort();
    assert.deepEqual(found, SITES);
  });

  for (const site of SITES) {
    describe(site, () => {
      const scriptPath = `${site}/js/${site}.user.js`;
      const source = readRepoFile(scriptPath);
      const metadata = parseMetadata(source);

      it('is a 2.x version', () => {
        assert.equal(metadata.version.length, 1);
        assert.match(metadata.version[0], /^2\.\d+\.\d+$/);
      });

      it('updates from its own raw URL on main', () => {
        assert.deepEqual(metadata.updateURL, [RAW_MAIN + scriptPath]);
        assert.deepEqual(metadata.downloadURL, [RAW_MAIN + scriptPath]);
      });

      it('has a name, namespace and at least one page to run on', () => {
        assert.equal(metadata.name.length, 1);
        assert.deepEqual(metadata.namespace, ['http://tampermonkey.net/']);
        assert.ok((metadata.match || []).length +
            (metadata.include || []).length > 0);
      });

      it('declares @connect for every GM_xmlhttpRequest host', () => {
        if (!(metadata.grant || []).includes('GM_xmlhttpRequest')) return;
        const hosts = [...source.matchAll(/https:\/\/([a-z0-9.-]+)\//g)]
            .map((match) => match[1])
            .filter((host) => host !== 'www.google.com' &&
                !/tampermonkey\.net$/.test(host));
        for (const host of new Set(hosts)) {
          assert.ok(metadata.connect.includes(host), `missing @connect ${host}`);
        }
      });

      it('points at stylesheets that exist in the repository', () => {
        for (const match of source.matchAll(
            /main\/([\w.-]+\/build\/stylesheets\/[\w.-]+\.css)/g)) {
          assert.ok(fs.existsSync(path.join(ROOT, match[1])), match[1]);
        }
      });
    });
  }
});
