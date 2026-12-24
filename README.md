<div align="center">

# My Tampermonkey Scripts

**Ethan Yu** · Personal tool

[![Tampermonkey](https://img.shields.io/badge/Tampermonkey-5.x-00485b)](https://www.tampermonkey.net/)
[![Scripts](https://img.shields.io/badge/Scripts-6-1f72ff)](#installation)
[![License](https://img.shields.io/badge/License-MIT-green)](LICENSE)

<img src="assets/teaser.jpg" width="90%" alt="Google results page on a 2560 px screen: pinned to the left before, centred after the Google script">

</div>

TL;DR: six small userscripts that fix the layout of Google, dict.cn and
Vocabulary.com, send ChatGPT prompts straight from the URL, clean recruiting
agencies out of LinkedIn job searches, and time a click on a local page.

## News

- 2026-12-24: LinkedIn 2.0.2 also works when you reach job search from
  inside LinkedIn or through the old `/jobs/search/` link: it loads on every
  LinkedIn page (top frame only) and acts on `/jobs/search-results` with or
  without a trailing slash.
- 2026-12-24: All six scripts are version 2.0.0. The LinkedIn script works
  again on LinkedIn's new `/jobs/search-results/` page (new card, Dismiss and
  Next selectors) and logs what it removes. The stylesheet scripts warn when
  their CSS can't be fetched. A jsdom test suite (`yarn test`) covers every
  script and runs in GitHub Actions on every push.
- 2026-12-14: Time setting 1.1.0 rejects times without AM/PM instead of
  failing silently, and still schedules the click when every latency test
  fails.
- 2026-12-14: dict.cn stylesheet no longer covers the site's header, search
  box and left menu after dict.cn's layout change.
- 2026-12-14: Google script rewritten for Google's current grid layout: the
  whole page now stays centred on wide screens (1.1.0).
- 2026-12-14: ChatGPT script works when logged out (new composer selector)
  and never sends a prompt twice (1.2.0).
- 2026-12-14: All scripts log with ISO 8601 timestamps; dict.cn and
  Vocabulary.com no longer trigger a Tampermonkey permission prompt.
- 2026-12-14: Installable `.user.js` versions of all six scripts, with
  auto-update from `main`.
- 2025-12-03: Added the ChatGPT auto-run script.
- 2024-04-15: Added the Vocabulary.com script.
- 2024-01-19: Added the dict.cn script.
- 2022-02-13: Added the Google script.

## Overview

Each site has its own folder. The installable script is
`<site>/js/<site>.user.js`; scripts that restyle a page fetch their compiled
stylesheet from `<site>/build/stylesheets/` on `main`, so a CSS fix reaches
every installed copy on the next page load. Tampermonkey checks `@updateURL`
for new script versions.

| Script | Runs on | What it does |
| --- | --- | --- |
| Google | `*.google*/search*` | Keeps the header, tabs, results and side panel centred on screens 1660 px and wider |
| dict.cn | `*.dict.cn/*` | Centres the dictionary content and removes the main column's left border |
| Vocabulary.com | `*.vocabulary.com/*` | Centres definition columns; part-of-speech icons can't be selected |
| ChatGPT | `chatgpt.com`, `chat.openai.com` | Fills in and sends the prompt from `?q=` or `?prompt=` |
| LinkedIn | `linkedin.com/*` (acts only on `/jobs/search/` and `/jobs/search-results/`) | Hides recruiting-agency jobs; moves to the next page when none are left |
| Time setting | `file:///Users/ethan/Downloads/1.html` | Adds a time box that clicks "Apply" at the set minute, minus measured latency |

## Installation

1. Install [Tampermonkey](https://www.tampermonkey.net/) in Chrome.
2. In `chrome://extensions`, open Tampermonkey's Details and turn on
   **Allow User Scripts**.
3. Open each install link and click **Install**:

| Script | Install |
| --- | --- |
| Google | [google.user.js](https://raw.githubusercontent.com/0x00000024/my-tampermonkey-script/main/google/js/google.user.js) |
| dict.cn | [dict.cn.user.js](https://raw.githubusercontent.com/0x00000024/my-tampermonkey-script/main/dict.cn/js/dict.cn.user.js) |
| Vocabulary.com | [vocabulary.com.user.js](https://raw.githubusercontent.com/0x00000024/my-tampermonkey-script/main/vocabulary.com/js/vocabulary.com.user.js) |
| ChatGPT | [chatgpt.user.js](https://raw.githubusercontent.com/0x00000024/my-tampermonkey-script/main/chatgpt/js/chatgpt.user.js) |
| LinkedIn | [linkedin.user.js](https://raw.githubusercontent.com/0x00000024/my-tampermonkey-script/main/linkedin/js/linkedin.user.js) |
| Time setting | [time-setting.user.js](https://raw.githubusercontent.com/0x00000024/my-tampermonkey-script/main/time-setting/js/time-setting.user.js) |

The time-setting script also needs **Allow access to file URLs** in the same
Details page.

## Quick Start

With the ChatGPT script installed, open:

```text
https://chatgpt.com/?q=Reply%20with%20only%20the%20word%20pineapple
```

The prompt is sent by itself and ChatGPT replies "pineapple". Use `?prompt=`
the same way.

## Usage

- **Google, dict.cn, Vocabulary.com:** nothing to do; the layout changes on
  page load. Check the browser console for `[<time>][Google] done: add CSS`.
- **ChatGPT:** add `?q=<text>` or `?prompt=<text>` to any chatgpt.com URL,
  for example from a browser search shortcut.
- **LinkedIn:** open a job search; agency jobs are dismissed and the script
  pages forward when a page has none left. Edit `AGENCY_KEYWORDS` to change
  what counts as an agency.
- **Time setting:** open `~/Downloads/1.html`, type a time such as `9:30 PM`
  (`H:MM AM` or `H:MM PM`) and click **Set Time**. The click fires that much
  earlier than the set minute as the fastest of ten test requests to
  weverse.io; check the console if nothing is scheduled.

## Development

Requires Node.js and Yarn 1 (`corepack enable` provides it).

```bash
yarn install          # installs sass and jsdom (dev dependencies)
yarn build:css        # rebuilds every build/stylesheets/*.css from scss/
yarn verify           # checks that every *.user.js parses
yarn test             # runs every script in jsdom against fixture pages
```

`yarn test` loads each real `.user.js` into a jsdom page with fake
Tampermonkey functions, timers and network (`tests/helpers/`), so scheduled
clicks and polling run instantly. GitHub Actions runs `yarn verify` and
`yarn test` on every push and pull request (`.github/workflows/test.yml`).

Edit stylesheets in `<site>/scss/` and rebuild; never edit the built CSS.

Bump `@version` in any changed `.user.js`, and update this README in the same
commit. [AGENTS.md](AGENTS.md) has the full project rules.

## Screenshots

<table>
<tr>
<td width="50%"><img src="assets/chatgpt.jpg" alt="ChatGPT conversation started from ?prompt=: the prompt was sent and ChatGPT replied mango"></td>
<td width="50%"><img src="assets/vocabulary-com.jpg" alt="Vocabulary.com word page for ubiquitous with centred definition columns"></td>
</tr>
<tr>
<td align="center">ChatGPT: <code>?prompt=</code> sent by itself</td>
<td align="center">Vocabulary.com: centred definitions</td>
</tr>
<tr>
<td width="50%"><img src="assets/dict-cn.jpg" alt="dict.cn entry for serendipity: content centred below an unobstructed header and search box"></td>
<td width="50%"></td>
</tr>
<tr>
<td align="center">dict.cn: centred, header and menu clear</td>
<td></td>
</tr>
</table>

## Project Structure

```text
my-tampermonkey-script/
  README.md          this file
  AGENTS.md          project rules for coding agents
  package.json       yarn scripts: build:css, verify, test
  .github/workflows/ CI: verify and test on every push
  tests/             node:test + jsdom tests, one folder per site
    helpers/         userscript harness and shared stylesheet-script tests
  assets/            README teaser and screenshots
  google/            Google results layout (js/, scss/, build/stylesheets/)
  dict.cn/           dict.cn layout (js/, scss/, build/stylesheets/)
  vocabulary.com/    Vocabulary.com layout (js/, scss/, build/stylesheets/)
  chatgpt/           ChatGPT auto-run (js/)
  linkedin/          LinkedIn agency filter (js/)
  time-setting/      timed Apply click (js/)
  freebsd/           unfinished stub
```

## License

[MIT](LICENSE)
