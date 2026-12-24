'use strict';

/**
 * Runs a real userscript file inside a jsdom page, with fakes for the
 * Tampermonkey API and for the browser features jsdom does not implement
 * (layout, execCommand, innerText, navigation timing). Timers and the clock
 * are driven by FakeClock so tests can jump through minutes instantly.
 */

const fs = require('node:fs');
const path = require('node:path');
const {JSDOM, VirtualConsole} = require('jsdom');

const ROOT = path.resolve(__dirname, '..', '..');
const ISO_TIMESTAMP = /^\[\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z\]/;
const EMPTY_PAGE =
    '<!doctype html><html><head></head><body></body></html>';

/**
 * @param {string} relativePath Path from the repository root.
 * @return {string} The file's text.
 */
function readRepoFile(relativePath) {
  return fs.readFileSync(path.join(ROOT, relativePath), 'utf8');
}

/**
 * Parses a userscript's metadata block.
 * @param {string} source Userscript source.
 * @return {!Object<string, !Array<string>>} Values per key, e.g. match.
 */
function parseMetadata(source) {
  const block = /\/\/ ==UserScript==([\s\S]*?)\/\/ ==\/UserScript==/
      .exec(source);
  if (!block) throw new Error('no ==UserScript== block');
  const metadata = {};
  for (const line of block[1].split('\n')) {
    const match = /^\/\/\s+@(\S+)\s*(.*)$/.exec(line.trim());
    if (!match) continue;
    (metadata[match[1]] = metadata[match[1]] || []).push(match[2].trim());
  }
  return metadata;
}

/** Deterministic replacement for setTimeout, Date and performance.now. */
class FakeClock {
  /** @param {number} startMs Epoch milliseconds the clock starts at. */
  constructor(startMs) {
    this.now = startMs;
    this.startMs = startMs;
    this.timers = [];
    this.nextId = 1;
  }

  /**
   * @param {function()} callback
   * @param {number=} delayMs
   * @return {number} Timer id.
   */
  setTimeout(callback, delayMs = 0) {
    const id = this.nextId++;
    this.timers.push({id, at: this.now + Math.max(0, delayMs || 0), callback});
    return id;
  }

  /** @param {number} id */
  clearTimeout(id) {
    this.timers = this.timers.filter((timer) => timer.id !== id);
  }

  /** @return {number} Pending timer count. */
  pending() {
    return this.timers.length;
  }

  /**
   * Moves time forward, running due timers in order and letting promise
   * callbacks (fetch, MutationObserver) settle after each one.
   * @param {number} ms
   */
  async advance(ms) {
    const end = this.now + ms;
    await flushMicrotasks();
    for (;;) {
      this.timers.sort((a, b) => a.at - b.at || a.id - b.id);
      const next = this.timers[0];
      if (!next || next.at > end) break;
      this.timers.shift();
      this.now = next.at;
      next.callback();
      await flushMicrotasks();
    }
    this.now = end;
  }
}

/** Lets queued promise callbacks run. */
async function flushMicrotasks() {
  for (let i = 0; i < 5; i++) await new Promise((resolve) => setImmediate(resolve));
}

/**
 * Installs browser features jsdom lacks, as small fakes.
 * @param {!Window} window
 * @param {!FakeClock} clock
 * @param {!Object} options
 */
function installBrowserFakes(window, clock, options) {
  const RealDate = window.Date;
  class FakeDate extends RealDate {
    constructor(...args) {
      if (args.length) {
        super(...args);
      } else {
        super(clock.now);
      }
    }
    static now() {
      return clock.now;
    }
  }
  window.Date = FakeDate;
  window.setTimeout = clock.setTimeout.bind(clock);
  window.clearTimeout = clock.clearTimeout.bind(clock);

  const entries = options.navigationEntries || [];
  window.performance.getEntriesByType =
      (type) => (type === 'navigation' ? entries : []);
  const performanceNow = options.performanceNow ||
      (() => clock.now - clock.startMs);
  window.performance.now = performanceNow;

  // No layout in jsdom: treat an element as rendered unless it or an
  // ancestor has display:none.
  Object.defineProperty(window.HTMLElement.prototype, 'offsetParent', {
    configurable: true,
    get() {
      for (let node = this; node; node = node.parentElement) {
        if (node.style && node.style.display === 'none') return null;
      }
      return this.parentElement;
    },
  });
  Object.defineProperty(window.HTMLElement.prototype, 'innerText', {
    configurable: true,
    get() {
      return this.textContent;
    },
  });

  const execCommandCalls = [];
  window.document.execCommand = (command, showUi, value) => {
    execCommandCalls.push({command, value});
    if (options.execCommand === 'unsupported') return false;
    const target = window.document.activeElement;
    if (command === 'insertText' && target) {
      if ('value' in target) {
        target.value = value;
      } else {
        target.textContent = value;
      }
      target.dispatchEvent(new window.Event('input', {bubbles: true}));
    }
    return true;
  };
  return {execCommandCalls};
}

/**
 * Loads a userscript into a fresh page.
 * @param {string} scriptPath Userscript path from the repository root.
 * @param {{
 *   url: string,
 *   html: (string|undefined),
 *   startTime: (number|undefined),
 *   runAfterLoad: (boolean|undefined),
 *   globals: (!Object|undefined),
 *   navigationEntries: (!Array|undefined),
 *   performanceNow: (function(): number|undefined),
 *   execCommand: (string|undefined),
 *   prepare: (function(!Window)|undefined),
 * }} options
 * @return {!Promise<!Object>} window, document, clock, logs, jsdomErrors and
 *     execCommandCalls.
 */
async function loadUserscript(scriptPath, options) {
  const logs = [];
  const jsdomErrors = [];
  const virtualConsole = new VirtualConsole();
  virtualConsole.on('jsdomError', (error) => jsdomErrors.push(error.message));

  const dom = new JSDOM(options.html || EMPTY_PAGE, {
    url: options.url,
    runScripts: 'outside-only',
    pretendToBeVisual: true,
    virtualConsole,
  });
  const {window} = dom;
  const clock = new FakeClock(options.startTime || Date.UTC(2026, 11, 24, 1));
  const {execCommandCalls} = installBrowserFakes(window, clock, options);

  const record = (level) => (...args) => logs.push({level, args});
  window.console = {
    log: record('log'),
    debug: record('debug'),
    info: record('info'),
    warn: record('warn'),
    error: record('error'),
  };
  Object.assign(window, options.globals || {});

  const loaded = new Promise((resolve) => {
    if (window.document.readyState === 'complete') {
      resolve();
    } else {
      window.addEventListener('load', resolve);
    }
  });
  if (options.runAfterLoad) await loaded;
  if (options.prepare) options.prepare(window);
  window.eval(readRepoFile(scriptPath));
  if (!options.runAfterLoad) await loaded;
  await flushMicrotasks();

  /** @return {!Array<string>} Logged lines, joined as strings. */
  const lines = () => logs.map((entry) => entry.args.map(String).join(' '));
  return {window, document: window.document, clock, logs, lines, jsdomErrors,
    execCommandCalls};
}

module.exports = {
  EMPTY_PAGE,
  FakeClock,
  ISO_TIMESTAMP,
  ROOT,
  flushMicrotasks,
  loadUserscript,
  parseMetadata,
  readRepoFile,
};
