// ==UserScript==
// @name         LinkedIn Jobs - Auto hide agencies & go next
// @namespace    http://tampermonkey.net/
// @version      2.0.2
// @description  Auto-hide recruiting agency jobs on LinkedIn search and jump to next page when none left
// @author       You
// @match        https://www.linkedin.com/*
// @noframes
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

  /**
   * Selectors for the job title, most specific first; the bare `p` is the
   * first paragraph of a /jobs/search-results/ card.
   */
  const TITLE_SELECTORS = [
    'h3',
    '.base-search-card__title',
    '.job-card-list__title',
    'p',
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

  /**
   * Job-card containers across LinkedIn's layouts. The /jobs/search-results/
   * page (2026) has generated class names, so its cards are found by their
   * component key instead.
   */
  const JOB_CARD_SELECTORS = [
    '[role="button"][componentkey^="job-card-component-ref-"]',
    'li[data-occludable-job-id]',
    '.jobs-search-results__list-item',
    '.job-card-container',
    '.base-card',
  ];

  /** "Next page" buttons, newest layout first, in English and Korean. */
  const NEXT_PAGE_SELECTORS = [
    'button[data-testid="pagination-controls-next-button-visible"]',
    'button[aria-label*="Next"]',
    'button[aria-label*="다음"]',
    '.artdeco-pagination__button--next',
    '.artdeco-pagination__button--next button',
  ];

  /**
   * Job-search pages. LinkedIn rewrites /jobs/search/ to /jobs/search-results
   * (no trailing slash) and moves between pages without reloading, so the
   * script runs on every LinkedIn page and only acts on these paths.
   */
  const JOB_SEARCH_PATH = /^\/jobs\/search(-results)?(\/|$)/;

  const FIRST_RUN_DELAY_MS = 2000;
  const MUTATION_DEBOUNCE_MS = 800;
  const NEXT_PAGE_COOLDOWN_MS = 5000;
  const DEBUG = false;

  let lastNextPageAt = 0;
  let processTimer = null;

  /**
   * Logs a lifecycle event with an ISO 8601 timestamp.
   * @param {...*} args Values to log.
   */
  function log(...args) {
    console.log(`[${new Date().toISOString()}][LI-Auto]`, ...args);
  }

  /**
   * Logs per-card detail, only when DEBUG is on.
   * @param {...*} args Values to log.
   */
  function debug(...args) {
    if (DEBUG) log(...args);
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
   * Finds the company name on a job card. The /jobs/search-results/ layout has
   * no class names to go by: its first paragraph is the title and the second
   * is the company.
   * @param {!Element} card
   * @return {string} The company name, or '' when none is found.
   */
  function findCompanyName(card) {
    for (const selector of COMPANY_SELECTORS) {
      const element = card.querySelector(selector);
      if (element && element.textContent.trim()) {
        return element.textContent.trim();
      }
    }
    const paragraphs = card.querySelectorAll('p');
    return paragraphs.length >= 2 ? paragraphs[1].textContent.trim() : '';
  }

  /**
   * Finds the job title on a job card.
   * @param {!Element} card
   * @return {string} The title, or '' when none is found.
   */
  function findJobTitle(card) {
    for (const selector of TITLE_SELECTORS) {
      const element = card.querySelector(selector);
      if (element && element.textContent.trim()) {
        return element.textContent.trim();
      }
    }
    return '';
  }

  /**
   * Decides whether a job card is from a recruiting agency, by company name
   * first and job title as a fallback.
   * @param {!Element} card
   * @return {boolean}
   */
  function isAgencyJob(card) {
    const companyText = findCompanyName(card);
    if (companyText) {
      debug('Company:', companyText);
      if (textLooksAgency(companyText)) return true;
    }
    // Some agencies and platforms only show up in the job title.
    return textLooksAgency(findJobTitle(card));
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
      debug('Clicking primary dismiss button (job-card-container__action).');
      primaryDismiss.click();
      return true;
    }

    for (const selector of DISMISS_SELECTORS) {
      const button = card.querySelector(selector);
      if (button) {
        debug('Clicking alt cancel/dismiss button:', selector);
        button.click();
        return true;
      }
    }

    debug('No cancel button found; hiding card visually.');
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

    for (const selector of NEXT_PAGE_SELECTORS) {
      const button = document.querySelector(selector);
      if (button && !button.disabled) {
        log('No jobs left on this page; clicking Next:', selector);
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
    if (!JOB_SEARCH_PATH.test(window.location.pathname)) return;
    const cards = getVisibleJobCards();
    if (!cards.length) {
      debug('No job cards found yet.');
      return;
    }

    let kept = 0;
    let removed = 0;
    for (const card of cards) {
      if (card.dataset.liAutoProcessed === '1') {
        if (card.dataset.liAutoKept === '1') kept++;
        continue;
      }
      card.dataset.liAutoProcessed = '1';
      if (isAgencyJob(card)) {
        debug('Agency/platform job detected, removing.');
        clickCancelButton(card);
        card.dataset.liAutoKept = '0';
        removed++;
      } else {
        debug('Keeping non-agency job.');
        card.dataset.liAutoKept = '1';
        kept++;
      }
    }

    if (removed) log(`Removed ${removed} agency job(s); kept ${kept}.`);
    if (kept === 0) goToNextPage();
  }

  log('Started on', window.location.pathname);
  setTimeout(processJobs, FIRST_RUN_DELAY_MS);

  // Re-run when LinkedIn loads more jobs or changes page.
  new MutationObserver(() => {
    clearTimeout(processTimer);
    processTimer = setTimeout(processJobs, MUTATION_DEBOUNCE_MS);
  }).observe(document.body, {childList: true, subtree: true});
})();
