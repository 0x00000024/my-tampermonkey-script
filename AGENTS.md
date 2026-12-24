# Project Agent Rules

Project-specific rules for this repository. They sit on top of the global
rules in `~/.agent-rules/` (read `~/.agent-rules/AGENTS.md` first).

## What this repository is

Tampermonkey userscripts, one folder per site:

```text
<site>/
  js/<site>.user.js      # the installable userscript (what Tampermonkey runs)
  js/<site>.js           # legacy copy, kept only for old installs
  scss/                  # stylesheet source, if the script injects CSS
  build/stylesheets/     # compiled CSS fetched by the script at runtime
tests/<site>/            # node:test + jsdom tests for that site's script
```

Sites: `google`, `dict.cn`, `vocabulary.com`, `chatgpt`, `linkedin`,
`time-setting` (`freebsd` is an unfinished stub).

## Layout rules (override the global `src/` layout)

- Do not move or rename `*.user.js` files or `build/stylesheets/*.css`.
  Their raw GitHub URLs on `main` are the install, `@updateURL`,
  `@downloadURL` and stylesheet URLs; moving them breaks auto-update for
  every installed copy.
- Leave the legacy `*.js` files alone unless asked; older installs still
  point at them.
- New scripts follow the same `<site>/js/<site>.user.js` pattern.

## Editing rules

- Bump `@version` in any `*.user.js` you change, or Tampermonkey will not
  pick up the update.
- Keep `@updateURL` / `@downloadURL` pointing at the file's own raw URL.
- Scripts that fetch from another domain with `GM_xmlhttpRequest` must
  declare it with `@connect`, or Tampermonkey blocks the request behind a
  permission prompt.
- Log through each script's `log()` helper: every line carries an ISO 8601
  timestamp and the script name. Never log secrets or page content.
- Stylesheets: edit `scss/`, then rebuild the CSS (below). Never edit
  `build/stylesheets/*.css` by hand.

## Build

Yarn 1 is the package manager (`yarn.lock`); `sass` and `jsdom` are the only
(dev) dependencies.

```bash
yarn install
yarn build:css    # compile every <site>/scss/ into build/stylesheets/
```

Add a new stylesheet to the `build:css` script in `package.json`.

## Validate

Before committing, run both (CI runs the same two commands):

```bash
yarn verify       # node --check on every *.user.js
yarn test         # node:test + jsdom suite in tests/
```

Tests live in `tests/<site>/<site>.user.test.js`. They load the real
`.user.js` through `tests/helpers/userscript-harness.js` (jsdom page, fake
`GM_*`, fake clock, fakes for layout/execCommand/innerText that jsdom lacks);
never copy script code into a test. Every function in a script needs a test
for its normal path and its edge or failure path. `tests/metadata.test.js`
checks versions, update URLs and `@connect` for every script.

Then load the changed script on its real site (Tampermonkey, or inject it
with Playwright at its `@run-at` time) and check the behaviour it promises.

## Documentation

- `README.md` follows `~/.agent-rules/standards/documentation/readme.md`
  (non-research layout: Usage, Development, Screenshots; no Citation).
- Update the README in the same commit as any user-visible change, per
  `~/.agent-rules/standards/workflow/documentation.md`: add a dated News
  entry, and refresh the script table, Screenshots or Project Structure when
  they change. Screenshots live in `assets/`.

## Commits

Conventional Commits as in `~/.agent-rules/standards/workflow/git.md`.
Changes reach users only after they are merged to `main`.
