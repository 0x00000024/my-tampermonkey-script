'use strict';

const assert = require('node:assert/strict');
const {describe, it} = require('node:test');
const {ISO_TIMESTAMP, loadUserscript} = require('../helpers/userscript-harness');

const SCRIPT = 'time-setting/js/time-setting.user.js';
const PAGE_URL = 'file:///Users/ethan/Downloads/1.html';
const APPLY_PAGE = '<!doctype html><html><body>' +
    '<button id="apply" type="button">Apply</button></body></html>';
/** 10:00:00 local time on 24 Dec 2026: every test schedules after this. */
const START = new Date(2026, 11, 24, 10, 0, 0).getTime();

/**
 * Loads the script on a page with an Apply button and a fake fetch whose
 * requests take the given durations (null = the request fails).
 * @param {!Array<?number>} durations One entry per latency request.
 * @param {!Object=} options Extra loadUserscript options.
 */
async function run(durations = Array(10).fill(50), options = {}) {
  const fetches = [];
  const applyClicks = [];
  // The script reads performance.now() once when each request starts (all
  // ten in a row) and once when each successful one finishes, in order.
  const finishTimes = durations.filter((duration) => duration !== null);
  let nowCalls = 0;
  const page = await loadUserscript(SCRIPT, {
    url: PAGE_URL,
    html: APPLY_PAGE,
    startTime: START,
    performanceNow: () => (nowCalls++ < durations.length ?
        0 : finishTimes.shift()),
    prepare: (window) => {
      let call = 0;
      window.fetch = (url, init) => {
        fetches.push({url, init});
        return durations[call++] === null ?
            Promise.reject(new Error('offline')) :
            Promise.resolve({type: 'opaque'});
      };
      window.document.getElementById('apply')?.addEventListener('click',
          () => applyClicks.push(window.Date.now()));
    },
    ...options,
  });
  return {...page, fetches, applyClicks};
}

/**
 * Types a time and clicks Set Time.
 * @param {!Document} document
 * @param {string} time
 */
function setTime(document, time) {
  document.querySelector('input[placeholder^="Time"]').value = time;
  [...document.querySelectorAll('button')]
      .find((button) => button.textContent === 'Set Time').click();
}

describe('Time setting userscript', () => {
  it('adds the time box and Set Time button once the page loads', async () => {
    const {document, lines} = await run();
    assert.ok(document.querySelector('input[placeholder="Time (HH:MM AM/PM)"]'));
    assert.ok([...document.querySelectorAll('button')]
        .some((button) => button.textContent === 'Set Time'));
    assert.ok(lines().some((line) => line.includes('Waiting for the document')));
  });

  it('adds the controls at once when injected after load', async () => {
    const {document, lines} = await run(undefined, {runAfterLoad: true});
    assert.ok(document.querySelector('input[placeholder^="Time"]'));
    assert.ok(lines().some((line) => line.includes('already fully loaded')));
  });

  it('logs with an ISO 8601 timestamp and its name', async () => {
    const {logs} = await run();
    assert.match(String(logs[0].args[0]), ISO_TIMESTAMP);
    assert.match(String(logs[0].args[0]), /\[Time Setting\]$/);
  });

  for (const bad of ['9:30', '25:00 PM', '0:15 AM', '13:00 PM', '9:60 AM',
    'noon']) {
    it(`rejects "${bad}" without testing the connection`, async () => {
      const {document, fetches, lines} = await run();
      setTime(document, bad);
      assert.equal(fetches.length, 0);
      assert.ok(lines().some((line) => line.includes(`Invalid time "${bad}"`)));
    });
  }

  it('clicks Apply at the set time minus the fastest response', async () => {
    const {document, clock, fetches, applyClicks, lines} =
        await run([120, 80, 95, 200, 110, 90, 85, 300, 100, 81]);
    setTime(document, '10:05 AM');
    await clock.advance(0);
    assert.equal(fetches.length, 10);
    assert.ok(fetches.every((request) => request.url === 'https://weverse.io' &&
        request.init.mode === 'no-cors'));
    assert.ok(lines().some((line) => line.includes('Lowest connection time: 80')));
    const target = new Date(2026, 11, 24, 10, 5, 0).getTime();
    await clock.advance(target - 80 - START - 1);
    assert.deepEqual(applyClicks, []);
    await clock.advance(1);
    assert.deepEqual(applyClicks, [target - 80]);
    assert.ok(lines().some((line) => line.includes('Apply button clicked')));
  });

  it('converts 12 PM to noon', async () => {
    const {document, clock, applyClicks} = await run();
    setTime(document, '12:30 pm');
    await clock.advance(3 * 60 * 60 * 1000);
    assert.deepEqual(applyClicks,
        [new Date(2026, 11, 24, 12, 30, 0).getTime() - 50]);
  });

  it('refuses a time that has already passed (12 AM is midnight)',
      async () => {
        const {document, clock, applyClicks, lines} = await run();
        setTime(document, '12:00 AM');
        await clock.advance(24 * 60 * 60 * 1000);
        assert.deepEqual(applyClicks, []);
        assert.ok(lines().some((line) => line.includes('already passed')));
      });

  it('still schedules without an offset when every test fails', async () => {
    const {document, clock, applyClicks, lines} = await run(Array(10).fill(null));
    setTime(document, '10:01 AM');
    await clock.advance(0);
    assert.ok(lines().some((line) => line.includes('All connection tests failed')));
    await clock.advance(60 * 1000);
    assert.deepEqual(applyClicks, [new Date(2026, 11, 24, 10, 1, 0).getTime()]);
  });

  it('reports a missing Apply button at the scheduled time', async () => {
    const {document, clock, lines} = await run();
    document.getElementById('apply').remove();
    setTime(document, '10:02 AM');
    await clock.advance(3 * 60 * 1000);
    assert.ok(lines().some((line) => line.includes('Apply button not found')));
  });
});
