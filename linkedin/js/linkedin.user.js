// ==UserScript==
// @name         LinkedIn Jobs - Auto hide agencies & go next
// @namespace    http://tampermonkey.net/
// @version      0.3.2
// @description  Auto-hide recruiting agency jobs on LinkedIn search and jump to next page when none left
// @author       You
// @match        https://www.linkedin.com/jobs/search/*
// @run-at       document-idle
// @grant        none
// @updateURL    https://raw.githubusercontent.com/0x00000024/my-tampermonkey-script/main/linkedin/js/linkedin.user.js
// @downloadURL  https://raw.githubusercontent.com/0x00000024/my-tampermonkey-script/main/linkedin/js/linkedin.user.js
// ==/UserScript==

(function () {
    'use strict';

    // --------------------------------------------------
    // CONFIG
    // --------------------------------------------------

    // Company name keywords that probably mean "recruiting agency"
    // (kept all the generic ones, and from the custom ones we ONLY keep "taskify ai")
    const AGENCY_KEYWORDS = [
        'recruitment',
        'recruiting',
        'recruiter',
        'talent',
        'staffing',
        'headhunter',
        'search firm',
        'consulting',
        'consultants',
        'placement',
        'hiring partner',
        'taskify ai'
    ];

    const DEBUG = false;
    function log(...args) {
        if (DEBUG) console.log(`[${new Date().toISOString()}][LI-Auto]`, ...args);
    }

    // --------------------------------------------------
    // HELPERS
    // --------------------------------------------------

    function textLooksAgency(text) {
        if (!text) return false;
        const lower = text.toLowerCase();
        return AGENCY_KEYWORDS.some(k => lower.includes(k));
    }

    function isAgencyJob(card) {
        // Try to get company name from common LinkedIn job-card selectors
        const companySelectors = [
            'span.job-card-container__company-name',
            '.job-card-container__company-name',
            '.base-search-card__subtitle',
            'a[data-control-name*="job_card_company"]',
            'a.job-card-container__link'
        ];

        let companyText = '';
        for (const sel of companySelectors) {
            const el = card.querySelector(sel);
            if (el && el.textContent.trim()) {
                companyText = el.textContent.trim();
                break;
            }
        }

        if (companyText) {
            log('Company:', companyText);
            if (textLooksAgency(companyText)) return true;
        }

        // Fallback: sometimes agency/platform name shows up in title
        const titleEl = card.querySelector('h3, .base-search-card__title, .job-card-list__title');
        if (titleEl && textLooksAgency(titleEl.textContent.trim())) {
            return true;
        }

        return false;
    }

    function clickCancelButton(card) {
        // Try the exact dismiss button style you pasted first
        const primaryDismiss = card.querySelector(
            'button.job-card-container__action[aria-label^="Dismiss"]'
        );
        if (primaryDismiss) {
            log('Clicking primary dismiss button (job-card-container__action).');
            primaryDismiss.click();
            return true;
        }

        // Other possible LinkedIn dismiss/hide buttons
        const possibleSelectors = [
            'button[aria-label*="Dismiss"]',
            'button[aria-label*="Hide"]',
            'button[aria-label*="Remove"]',
            '.jobs-search-results-list__list-item-dismiss',
            '.artdeco-button[aria-label*="Dismiss"]',
            'div[aria-label*="Dismiss"]',
            'div[aria-label*="Hide"]'
        ];

        for (const sel of possibleSelectors) {
            const btn = card.querySelector(sel);
            if (btn) {
                log('Clicking alt cancel/dismiss button:', sel, btn);
                btn.click();
                return true;
            }
        }

        // If we can't find LinkedIn's own cancel button, just hide it visually
        log('No cancel button found; hiding card visually.');
        card.style.display = 'none';
        return false;
    }

    function getVisibleJobCards() {
        const selectors = [
            'li[data-occludable-job-id]',     // common LinkedIn job list items
            '.jobs-search-results__list-item',
            '.job-card-container',
            '.base-card'
        ];

        const cards = new Set();
        selectors.forEach(sel => {
            document.querySelectorAll(sel).forEach(el => cards.add(el));
        });

        return Array.from(cards).filter(el => el.offsetParent !== null);
    }

    function goToNextPage() {
        // Prevent spamming next
        if (window.__liAutoNextClicked && Date.now() - window.__liAutoNextClicked < 5000) {
            return;
        }
        window.__liAutoNextClicked = Date.now();

        log('Trying to go to next page...');

        const nextSelectors = [
            'button[aria-label*="Next"]',
            'button[aria-label*="다음"]',
            '.artdeco-pagination__button--next',
            '.artdeco-pagination__button--next button'
        ];

        for (const sel of nextSelectors) {
            const btn = document.querySelector(sel);
            if (btn && !btn.disabled) {
                log('Clicking next button via selector:', sel);
                btn.click();
                return;
            }
        }

        // Fallback: change ?page=N parameter manually
        try {
            const url = new URL(window.location.href);
            const current = parseInt(url.searchParams.get('page') || '1', 10);
            url.searchParams.set('page', String(current + 1));
            log('No next button found; navigating to', url.toString());
            window.location.href = url.toString();
        } catch (e) {
            console.error(`[${new Date().toISOString()}][LI-Auto] Failed to navigate to next page`, e);
        }
    }

    function processJobs() {
        const cards = getVisibleJobCards();
        if (!cards.length) {
            log('No job cards found yet.');
            return;
        }

        let kept = 0;

        cards.forEach(card => {
            // Skip if we already processed this card
            if (card.dataset.liAutoProcessed === '1') {
                if (card.dataset.liAutoKept === '1') kept++;
                return;
            }

            const agency = isAgencyJob(card);
            if (agency) {
                log('Agency/platform job detected, removing.');
                clickCancelButton(card);
                card.dataset.liAutoProcessed = '1';
                card.dataset.liAutoKept = '0';
            } else {
                log('Keeping non-agency job.');
                card.dataset.liAutoProcessed = '1';
                card.dataset.liAutoKept = '1';
                kept++;
            }
        });

        log('Jobs kept on this page:', kept);

        // If we had jobs, but all of them are agency and removed → go next
        if (kept === 0 && cards.length > 0) {
            goToNextPage();
        }
    }

    // --------------------------------------------------
    // INIT
    // --------------------------------------------------

    // Run once after page settles a bit
    setTimeout(processJobs, 2000);

    // Re-run when the DOM changes (e.g. scroll, LinkedIn loads more jobs, page changes)
    const observer = new MutationObserver(() => {
        clearTimeout(window.__liAutoProcessTimeout);
        window.__liAutoProcessTimeout = setTimeout(processJobs, 800);
    });

    observer.observe(document.body, {
        childList: true,
        subtree: true
    });

})();
