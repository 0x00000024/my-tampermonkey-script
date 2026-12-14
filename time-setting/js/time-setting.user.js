// ==UserScript==
// @name         Input Fields Addition for Time Setting
// @namespace    http://tampermonkey.net/
// @version      1.0.2
// @description  Adds input fields for time setting and a reserved use without scheduling an action.
// @author       Ethan Yu
// @include      file:///Users/ethan/Downloads/1.html
// @grant        none
// @updateURL    https://raw.githubusercontent.com/0x00000024/my-tampermonkey-script/main/time-setting/js/time-setting.user.js
// @downloadURL  https://raw.githubusercontent.com/0x00000024/my-tampermonkey-script/main/time-setting/js/time-setting.user.js
// ==/UserScript==

(() => {
  'use strict';

  /** Site whose response time is measured before scheduling the click. */
  const LATENCY_TEST_URL = 'https://weverse.io';
  /** Number of parallel requests used to measure the response time. */
  const LATENCY_TEST_COUNT = 10;
  /** The button clicked at the scheduled time. */
  const APPLY_BUTTON_XPATH = "//button[contains(text(), 'Apply')]";

  /**
   * Logs with an ISO 8601 timestamp; the scheduled click depends on timing,
   * so exact times matter.
   * @param {...*} args Values to log.
   */
  function log(...args) {
    console.log(`[${new Date().toISOString()}][Time Setting]`, ...args);
  }

  log('Tampermonkey script loaded: Input Fields Addition for Time Setting');

  /** Adds the time box and the "Set Time" button to the top-right corner. */
  function addTimeSettingElements() {
    log('Adding time setting elements...');
    const timeInput = document.createElement('input');
    timeInput.type = 'text';
    timeInput.placeholder = 'Time (HH:MM AM/PM)';
    Object.assign(timeInput.style,
        {position: 'fixed', top: '10px', right: '10px', zIndex: 1000});

    const setTimeButton = document.createElement('button');
    setTimeButton.textContent = 'Set Time';
    Object.assign(setTimeButton.style,
        {position: 'fixed', top: '70px', right: '10px', zIndex: 1000});
    setTimeButton.onclick = () => {
      log('Set Time button clicked. Time set to: ' + timeInput.value);
      testConnectionAndSchedule(timeInput.value);
    };

    document.body.appendChild(timeInput);
    document.body.appendChild(setTimeButton);
    log('Time setting elements added to the page.');
  }

  /**
   * Measures the fastest response from LATENCY_TEST_URL (no-cors, so only the
   * timing is visible), then schedules the click that much earlier.
   * @param {string} timeValue Time typed by the user, e.g. "9:30 PM".
   */
  function testConnectionAndSchedule(timeValue) {
    log('Testing connection to weverse.io...');
    const durations = [];
    let completed = 0;

    for (let i = 0; i < LATENCY_TEST_COUNT; i++) {
      const startedAt = performance.now();
      fetch(LATENCY_TEST_URL, {mode: 'no-cors'})
          .then(() => {
            const duration = performance.now() - startedAt;
            durations.push(duration);
            log(`Test ${i + 1}: ${duration} ms`);
          })
          .catch((error) => {
            log('Error testing connection:', error);
          })
          .finally(() => {
            completed++;
            if (completed === LATENCY_TEST_COUNT) {
              const lowestDuration = Math.min(...durations);
              log(`Lowest connection time: ${lowestDuration} ms`);
              scheduleClick(timeValue, lowestDuration);
            }
          });
    }
  }

  /**
   * Clicks the Apply button at the given time today, minus the measured
   * connection delay.
   * @param {string} timeValue Time in "H:MM AM" / "H:MM PM" form.
   * @param {number} connectionDelay Milliseconds to fire early.
   */
  function scheduleClick(timeValue, connectionDelay) {
    log('Scheduling click for time:', timeValue,
        'with additional delay:', connectionDelay, 'ms');

    const [time, modifier] = timeValue.split(' ');
    let [hours, minutes] = time.split(':');
    hours = parseInt(hours, 10);
    minutes = parseInt(minutes, 10);

    if (modifier.toUpperCase() === 'PM' && hours < 12) hours += 12;
    if (modifier.toUpperCase() === 'AM' && hours === 12) hours = 0;
    log(`Converted time: ${hours}:${minutes} (24-hour format)`);

    const now = new Date();
    const target = new Date(
        now.getFullYear(), now.getMonth(), now.getDate(), hours, minutes, 0);
    const delay = target - now - connectionDelay;
    log(`Adjusted delay until click: ${delay} milliseconds`);

    if (delay <= 0) {
      log('The specified time has already passed. Please set a future time.');
      return;
    }
    setTimeout(() => {
      log('Attempting to click the Apply button...');
      const applyButton = document.evaluate(
          APPLY_BUTTON_XPATH, document, null,
          XPathResult.FIRST_ORDERED_NODE_TYPE, null).singleNodeValue;
      if (applyButton) {
        applyButton.click();
        log('Apply button clicked successfully.');
      } else {
        log('Apply button not found.');
      }
    }, delay);
  }

  if (document.readyState === 'complete') {
    log('Document is already fully loaded. Initializing script...');
    addTimeSettingElements();
  } else {
    log('Waiting for the document to fully load...');
    window.addEventListener('load', () => {
      log('Page loaded. Initializing script...');
      addTimeSettingElements();
    });
  }
})();
