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

(() => {
  'use strict';

  /**
   * Company-name keywords that probably mean a recruiting agency. Generic
   * terms plus one specific platform ("taskify ai").
   */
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
    'taskify ai',
  ];

  /** Selectors for the company name on a job card, most specific first. */
  const COMPANY_SELECTORS = [
    'span.job-card-container__company-name',
    '.job-card-container__company-name',
    '.base-search-card__subtitle',
    'a[data-control-name*="job_card_company"]',
    'a.job-card-container__link',
  ];

  /** LinkedIn's own dismiss/hide buttons, tried after the primary one. */
  const DISMISS_SELECTORS = [
    'button[aria-label*="Dismiss"]',
    'button[aria-label*="Hide"]',
    'button[aria-label*="Remove"]',
    '.jobs-search-results-list__list-item-dismiss',
    '.artdeco-button[aria-label*="Dismiss"]',
    'div[aria-label*="Dismiss"]',
    'div[aria-label*="Hide"]',
  ];

  /** Job-card containers across LinkedIn's logged-in and guest layouts. */
  const JOB_CARD_SELECTORS = [
    'li[data-occludable-job-id]',
    '.jobs-search-results__list-item',
    '.job-card-container',
    '.base-card',
  ];

  /** "Next page" buttons, in English and Korean. */
  const NEXT_PAGE_SELECTORS = [
    'button[aria-label*="Next"]',
    'button[aria-label*="다음"]',
    '.artdeco-pagination__button--next',
    '.artdeco-pagination__button--next button',
  ];

  const FIRST_RUN_DELAY_MS = 2000;
  const MUTATION_DEBOUNCE_MS = 800;
  const NEXT_PAGE_COOLDOWN_MS = 5000;
  const DEBUG = false;

  let lastNextPageAt = 0;
  let processTimer = null;

  /**
   * Logs debug output with an ISO 8601 timestamp when DEBUG is on.
   * @param {...*} args Values to log.
   */
  function log(...args) {
    if (DEBUG) console.log(`[${new Date().toISOString()}][LI-Auto]`, ...args);
  }

  /**
   * @param {?string} text
   * @return {boolean} Whether the text contains an agency keyword.
   */
  function textLooksAgency(text) {
    if (!text) return false;
    const lower = text.toLowerCase();
    return AGENCY_KEYWORDS.some((keyword) => lower.includes(keyword));
  }

  /**
   * Decides whether a job card is from a recruiting agency, by company name
   * first and job title as a fallback.
   * @param {!Element} card
   * @return {boolean}
   */
  function isAgencyJob(card) {
    let companyText = '';
    for (const selector of COMPANY_SELECTORS) {
      const element = card.querySelector(selector);
      if (element && element.textContent.trim()) {
        companyText = element.textContent.trim();
        break;
      }
    }

    if (companyText) {
      log('Company:', companyText);
      if (textLooksAgency(companyText)) return true;
    }

    // Some agencies and platforms only show up in the job title.
    const title = card.querySelector(
        'h3, .base-search-card__title, .job-card-list__title');
    return Boolean(title && textLooksAgency(title.textContent.trim()));
  }

  /**
   * Removes a card with LinkedIn's own dismiss button, or hides it when there
   * is none.
   * @param {!Element} card
   * @return {boolean} True when a LinkedIn button was clicked.
   */
  function clickCancelButton(card) {
    const primaryDismiss = card.querySelector(
        'button.job-card-container__action[aria-label^="Dismiss"]');
    if (primaryDismiss) {
      log('Clicking primary dismiss button (job-card-container__action).');
      primaryDismiss.click();
      return true;
    }

    for (const selector of DISMISS_SELECTORS) {
      const button = card.querySelector(selector);
      if (button) {
        log('Clicking alt cancel/dismiss button:', selector, button);
        button.click();
        return true;
      }
    }

    log('No cancel button found; hiding card visually.');
    card.style.display = 'none';
    return false;
  }

  /** @return {!Array<!Element>} Visible job cards, without duplicates. */
  function getVisibleJobCards() {
    const cards = new Set();
    for (const selector of JOB_CARD_SELECTORS) {
      document.querySelectorAll(selector).forEach((card) => cards.add(card));
    }
    return Array.from(cards).filter((card) => card.offsetParent !== null);
  }

  /**
   * Goes to the next results page: clicks LinkedIn's Next button, or bumps the
   * ?page= parameter. Ignored within NEXT_PAGE_COOLDOWN_MS of the last call.
   */
  function goToNextPage() {
    if (Date.now() - lastNextPageAt < NEXT_PAGE_COOLDOWN_MS) return;
    lastNextPageAt = Date.now();

    log('Trying to go to next page...');
    for (const selector of NEXT_PAGE_SELECTORS) {
      const button = document.querySelector(selector);
      if (button && !button.disabled) {
        log('Clicking next button via selector:', selector);
        button.click();
        return;
      }
    }

    try {
      const url = new URL(window.location.href);
      const currentPage = parseInt(url.searchParams.get('page') || '1', 10);
      url.searchParams.set('page', String(currentPage + 1));
      log('No next button found; navigating to', url.toString());
      window.location.href = url.toString();
    } catch (error) {
      console.error(
          `[${new Date().toISOString()}][LI-Auto] ` +
              'Failed to navigate to next page',
          error);
    }
  }

  /**
   * Removes agency jobs from the visible cards (each card once) and moves to
   * the next page when every card on this page was an agency job.
   */
  function processJobs() {
    const cards = getVisibleJobCards();
    if (!cards.length) {
      log('No job cards found yet.');
      return;
    }

    let kept = 0;
    for (const card of cards) {
      if (card.dataset.liAutoProcessed === '1') {
        if (card.dataset.liAutoKept === '1') kept++;
        continue;
      }
      card.dataset.liAutoProcessed = '1';
      if (isAgencyJob(card)) {
        log('Agency/platform job detected, removing.');
        clickCancelButton(card);
        card.dataset.liAutoKept = '0';
      } else {
        log('Keeping non-agency job.');
        card.dataset.liAutoKept = '1';
        kept++;
      }
    }

    log('Jobs kept on this page:', kept);
    if (kept === 0) goToNextPage();
  }

  setTimeout(processJobs, FIRST_RUN_DELAY_MS);

  // Re-run when LinkedIn loads more jobs or changes page.
  new MutationObserver(() => {
    clearTimeout(processTimer);
    processTimer = setTimeout(processJobs, MUTATION_DEBOUNCE_MS);
  }).observe(document.body, {childList: true, subtree: true});
})();
