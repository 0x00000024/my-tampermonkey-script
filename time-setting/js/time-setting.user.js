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

(function() {
    'use strict';

    // Log with an ISO 8601 timestamp; the scheduled click depends on timing, so exact times matter.
    function log(...args) {
        console.log(`[${new Date().toISOString()}][Time Setting]`, ...args);
    }

    log('Tampermonkey script loaded: Input Fields Addition for Time Setting');

    // Function to add input elements and button for time setting
    function addTimeSettingElements() {
        log('Adding time setting elements...');
        const timeInput = document.createElement('input');
        timeInput.type = 'text';
        timeInput.placeholder = 'Time (HH:MM AM/PM)';
        timeInput.style.position = 'fixed';
        timeInput.style.top = '10px';
        timeInput.style.right = '10px';
        timeInput.style.zIndex = 1000;

        const setTimeButton = document.createElement('button');
        setTimeButton.textContent = 'Set Time';
        setTimeButton.style.position = 'fixed';
        setTimeButton.style.top = '70px';
        setTimeButton.style.right = '10px';
        setTimeButton.style.zIndex = 1000;
        setTimeButton.onclick = function() {
            log('Set Time button clicked. Time set to: ' + timeInput.value);
            const timeValue = timeInput.value;
            testConnectionAndSchedule(timeValue);
        };

        document.body.appendChild(timeInput);
        document.body.appendChild(setTimeButton);
        log('Time setting elements added to the page.');
    }

    // Modified function to test connection with no-cors mode
    function testConnectionAndSchedule(timeValue) {
        log('Testing connection to weverse.io...');

        const tests = 10;
        let testResults = [];
        let completedTests = 0;

        for (let i = 0; i < tests; i++) {
            const start = performance.now();

            // Use no-cors mode to bypass CORS policy
            fetch('https://weverse.io', { mode: 'no-cors' })
                .then(() => {
                const end = performance.now();
                const duration = end - start;
                testResults.push(duration);
                log(`Test ${i + 1}: ${duration} ms`);
            })
                .catch(error => {
                log('Error testing connection:', error);
            })
                .finally(() => {
                completedTests++;
                if (completedTests === tests) {
                    const lowestDuration = Math.min(...testResults);
                    log(`Lowest connection time: ${lowestDuration} ms`);
                    scheduleClick(timeValue, lowestDuration);
                }
            });
        }
    }

    // Modified function to include an additional delay based on connection test
    function scheduleClick(timeValue, connectionDelay) {
        log('Scheduling click for time:', timeValue, 'with additional delay:', connectionDelay, 'ms');

        const [time, modifier] = timeValue.split(' ');
        let [hours, minutes] = time.split(':');
        hours = parseInt(hours, 10);
        minutes = parseInt(minutes, 10);

        if (modifier.toUpperCase() === 'PM' && hours < 12) {
            hours += 12;
        }
        if (modifier.toUpperCase() === 'AM' && hours === 12) {
            hours = 0;
        }

        log(`Converted time: ${hours}:${minutes} (24-hour format)`);

        const now = new Date();
        const targetTime = new Date(now.getFullYear(), now.getMonth(), now.getDate(), hours, minutes, 0);
        let delay = targetTime - now;

        // Adjust delay by subtracting the lowest connection delay
        delay -= connectionDelay;

        log(`Adjusted delay until click: ${delay} milliseconds`);

        if (delay > 0) {
            setTimeout(function() {
                log('Attempting to click the Apply button...');
                const xpath = "//button[contains(text(), 'Apply')]";
                const applyButton = document.evaluate(xpath, document, null, XPathResult.FIRST_ORDERED_NODE_TYPE, null).singleNodeValue;
                if (applyButton) {
                    applyButton.click();
                    log('Apply button clicked successfully.');
                } else {
                    log('Apply button not found.');
                }
            }, delay);
        } else {
            log('The specified time has already passed. Please set a future time.');
        }
    }


    function documentReady() {
        if (document.readyState === 'complete') {
            log('Document is already fully loaded. Initializing script...');
            addTimeSettingElements();
        } else {
            log('Waiting for the document to fully load...');
            window.addEventListener('load', function() {
                log('Page loaded. Initializing script...');
                addTimeSettingElements();
            }, false);
        }
    }

    documentReady();
})();
