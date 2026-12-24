'use strict';

const assert = require('node:assert/strict');
const {describe, it} = require('node:test');
const {ISO_TIMESTAMP, flushMicrotasks, loadUserscript, parseMetadata,
  readRepoFile} = require('../helpers/userscript-harness');

const SCRIPT = 'linkedin/js/linkedin.user.js';
const SEARCH_RESULTS_URL =
    'https://www.linkedin.com/jobs/search-results/?keywords=vision';
const FIRST_RUN_MS = 2000;
const DEBOUNCE_MS = 800;

/**
 * A job card in the 2026 /jobs/search-results/ layout: no class names, title
 * in the first paragraph, company in the second, a Dismiss button.
 * @param {string} id
 * @param {string} title
 * @param {string} company
 * @return {string}
 */
function resultsCard(id, title, company) {
  return `<div role="button" tabindex="0" ` +
      `componentkey="job-card-component-ref-${id}">` +
      `<div componentkey="job-card-component-ref-${id}"><div><div>` +
      `<p><span>${title}</span><span aria-hidden="true">${title}</span></p>` +
      `<div><p>${company}</p></div><p>Seoul (On-site)</p></div>` +
      `<div><button type="button" aria-label="Dismiss ${title} job">x` +
      '</button></div></div></div></div>';
}

/**
 * @param {string} cards
 * @param {boolean=} withNext Whether to add the Next pagination button.
 * @return {string}
 */
function resultsPage(cards, withNext = true) {
  const next = withNext ?
      '<button type="button" ' +
          'data-testid="pagination-controls-next-button-visible">Next' +
          '</button>' :
      '';
  return `<!doctype html><html><body><main id="list">${cards}</main>${next}` +
      '</body></html>';
}

/**
 * Records clicks on every button of the page.
 * @param {!Window} window
 * @return {!Array<string>} aria-label or data-testid of each clicked button.
 */
function recordClicks(window) {
  const clicks = [];
  window.document.addEventListener('click', (event) => {
    const button = event.target.closest('button');
    if (button) {
      clicks.push(button.getAttribute('aria-label') ||
          button.getAttribute('data-testid'));
    }
  }, true);
  return clicks;
}

/**
 * Loads the script at document-idle on the given page.
 * @param {string} html
 * @param {string=} url
 */
async function run(html, url = SEARCH_RESULTS_URL) {
  let clicks = [];
  const page = await loadUserscript(SCRIPT, {
    url,
    html,
    runAfterLoad: true,
    prepare: (window) => {
      clicks = recordClicks(window);
    },
  });
  return {...page, clicks};
}

describe('LinkedIn jobs userscript', () => {
  it('runs on every LinkedIn page so in-app navigation is covered', () => {
    const metadata = parseMetadata(readRepoFile(SCRIPT));
    assert.deepEqual(metadata.match, ['https://www.linkedin.com/*']);
    assert.deepEqual(metadata.noframes, ['']);
  });

  it('treats /jobs/search-results without a slash as job search',
      async () => {
        const {clock, clicks} = await run(resultsPage(
            resultsCard('1', 'Engineer', 'Acme Recruiting')),
        'https://www.linkedin.com/jobs/search-results?keywords=vision');
        await clock.advance(FIRST_RUN_MS);
        assert.ok(clicks.includes('Dismiss Engineer job'));
      });

  it('does not mistake other /jobs/ pages for job search', async () => {
    const {clock, clicks} = await run(resultsPage(
        resultsCard('1', 'Engineer', 'Acme Recruiting')),
    'https://www.linkedin.com/jobs/searches-saved/');
    await clock.advance(FIRST_RUN_MS);
    assert.deepEqual(clicks, []);
  });

  it('leaves job cards alone outside job search', async () => {
    const {clock, clicks} = await run(resultsPage(
        resultsCard('1', 'Engineer', 'Acme Recruiting')),
    'https://www.linkedin.com/feed/');
    await clock.advance(FIRST_RUN_MS);
    assert.deepEqual(clicks, []);
  });

  it('starts filtering after LinkedIn navigates to job search', async () => {
    const {window, clock, clicks} = await run(resultsPage(''),
        'https://www.linkedin.com/jobs/search/?keywords=vision');
    await clock.advance(FIRST_RUN_MS);
    // LinkedIn's rewrite drops the trailing slash.
    window.history.replaceState({}, '',
        '/jobs/search-results?keywords=vision');
    window.document.getElementById('list').insertAdjacentHTML('beforeend',
        resultsCard('1', 'Engineer', 'Acme Recruiting') +
        resultsCard('2', 'Research Scientist', 'Mineflow'));
    await flushMicrotasks();
    await clock.advance(DEBOUNCE_MS);
    assert.deepEqual(clicks, ['Dismiss Engineer job']);
  });

  it('dismisses agency jobs on the search-results page and keeps others',
      async () => {
        const {clock, clicks, lines} = await run(resultsPage(
            resultsCard('1', 'Research Scientist', 'Mineflow') +
            resultsCard('2', 'Vision Engineer', 'Acme Recruiting Group')));
        await clock.advance(FIRST_RUN_MS);
        assert.deepEqual(clicks, ['Dismiss Vision Engineer job']);
        assert.ok(lines().some(
            (line) => line.includes('Removed 1 agency job(s); kept 1.')));
      });

  it('catches agencies that only show up in the job title', async () => {
    const {clock, clicks} = await run(resultsPage(
        resultsCard('1', 'Talent Partner (Vision)', 'Mineflow') +
        resultsCard('2', 'Research Scientist', 'Anthropic')));
    await clock.advance(FIRST_RUN_MS);
    assert.deepEqual(clicks, ['Dismiss Talent Partner (Vision) job']);
  });

  it('clicks Next when every job on the page is an agency job', async () => {
    const {clock, clicks, lines} = await run(resultsPage(
        resultsCard('1', 'Engineer', 'Top Staffing') +
        resultsCard('2', 'Scientist', 'Global Talent Search')));
    await clock.advance(FIRST_RUN_MS);
    assert.deepEqual(clicks, [
      'Dismiss Engineer job',
      'Dismiss Scientist job',
      'pagination-controls-next-button-visible',
    ]);
    assert.ok(lines().some((line) => line.includes('clicking Next')));
  });

  it('falls back to ?page=2 when there is no Next button', async () => {
    const {clock, lines, jsdomErrors} = await run(resultsPage(
        resultsCard('1', 'Engineer', 'Top Staffing'), false));
    await clock.advance(FIRST_RUN_MS);
    assert.ok(lines().some((line) => line.includes(
        'navigating to https://www.linkedin.com/jobs/search-results/' +
        '?keywords=vision&page=2')));
    assert.ok(jsdomErrors.some((message) => /navigation/i.test(message)));
  });

  it('goes to the next page at most once per cooldown', async () => {
    const {window, clock, clicks} = await run(resultsPage(
        resultsCard('1', 'Engineer', 'Top Staffing')));
    await clock.advance(FIRST_RUN_MS);
    const list = window.document.getElementById('list');
    list.insertAdjacentHTML('beforeend',
        resultsCard('2', 'Scientist', 'Talent Hub'));
    await flushMicrotasks();
    await clock.advance(DEBOUNCE_MS);
    const nextClicks = () => clicks.filter((label) => label.startsWith('pag'));
    assert.equal(nextClicks().length, 1);
    await clock.advance(5000);
    list.insertAdjacentHTML('beforeend',
        resultsCard('3', 'Analyst', 'Staffing Co'));
    await flushMicrotasks();
    await clock.advance(DEBOUNCE_MS);
    assert.equal(nextClicks().length, 2);
  });

  it('handles jobs LinkedIn loads after the first pass', async () => {
    const {window, clock, clicks} = await run(resultsPage(
        resultsCard('1', 'Research Scientist', 'Mineflow')));
    await clock.advance(FIRST_RUN_MS);
    assert.deepEqual(clicks, []);
    window.document.getElementById('list').insertAdjacentHTML('beforeend',
        resultsCard('2', 'Engineer', 'Hiring Partner Inc'));
    await flushMicrotasks();
    await clock.advance(DEBOUNCE_MS);
    assert.deepEqual(clicks, ['Dismiss Engineer job']);
  });

  it('processes each card only once', async () => {
    const {window, clock, clicks} = await run(resultsPage(
        resultsCard('1', 'Engineer', 'Acme Recruiting') +
        resultsCard('2', 'Research Scientist', 'Mineflow')));
    await clock.advance(FIRST_RUN_MS);
    window.document.body.appendChild(window.document.createElement('div'));
    await flushMicrotasks();
    await clock.advance(DEBOUNCE_MS);
    assert.deepEqual(clicks, ['Dismiss Engineer job']);
  });

  it('ignores cards that are not rendered', async () => {
    const hidden = `<div style="display:none">${
      resultsCard('1', 'Engineer', 'Acme Recruiting')}</div>`;
    const {clock, clicks} = await run(resultsPage(
        hidden + resultsCard('2', 'Research Scientist', 'Mineflow')));
    await clock.advance(FIRST_RUN_MS);
    assert.deepEqual(clicks, []);
  });

  it('does nothing on a page without job cards', async () => {
    const {clock, clicks, lines} = await run(resultsPage('', true));
    await clock.advance(FIRST_RUN_MS);
    assert.deepEqual(clicks, []);
    assert.deepEqual(lines().map((line) => line.replace(/^\S+ /, '')),
        ['Started on /jobs/search-results/']);
  });

  it('logs lifecycle events with an ISO 8601 timestamp', async () => {
    const {logs} = await run(resultsPage(''));
    assert.match(String(logs[0].args[0]), ISO_TIMESTAMP);
    assert.match(String(logs[0].args[0]), /\[LI-Auto\]$/);
  });

  describe('older /jobs/search/ layout', () => {
    const oldUrl = 'https://www.linkedin.com/jobs/search/?keywords=vision';

    /**
     * @param {string} company
     * @param {string} dismissButton
     * @return {string}
     */
    function oldPage(company, dismissButton) {
      return '<!doctype html><html><body><ul>' +
          `<li data-occludable-job-id="1"><h3>Engineer</h3>` +
          `<span class="job-card-container__company-name">${company}</span>` +
          `${dismissButton}</li>` +
          '<li data-occludable-job-id="2"><h3>Scientist</h3>' +
          '<span class="job-card-container__company-name">Mineflow</span>' +
          '</li></ul></body></html>';
    }

    it('uses the card\'s primary Dismiss button', async () => {
      const {clock, clicks} = await run(oldPage('Acme Staffing',
          '<button class="job-card-container__action" ' +
              'aria-label="Dismiss Engineer job">x</button>'), oldUrl);
      await clock.advance(FIRST_RUN_MS);
      assert.deepEqual(clicks, ['Dismiss Engineer job']);
    });

    it('falls back to other hide buttons', async () => {
      const {clock, clicks} = await run(oldPage('Acme Staffing',
          '<button aria-label="Hide this job">x</button>'), oldUrl);
      await clock.advance(FIRST_RUN_MS);
      assert.deepEqual(clicks, ['Hide this job']);
    });

    it('hides a card that has no dismiss button', async () => {
      const {document, clock, clicks} =
          await run(oldPage('Acme Consulting', ''), oldUrl);
      await clock.advance(FIRST_RUN_MS);
      assert.deepEqual(clicks, []);
      const card = document.querySelector('[data-occludable-job-id="1"]');
      assert.equal(card.style.display, 'none');
      assert.equal(card.dataset.liAutoKept, '0');
    });

    it('keeps a card with no company or title text', async () => {
      const {document, clock} = await run(
          '<!doctype html><html><body><ul><li data-occludable-job-id="9">' +
          '</li></ul></body></html>', oldUrl);
      await clock.advance(FIRST_RUN_MS);
      const card = document.querySelector('[data-occludable-job-id="9"]');
      assert.equal(card.dataset.liAutoKept, '1');
    });
  });
});
