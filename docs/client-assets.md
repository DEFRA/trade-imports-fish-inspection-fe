# Client assets

The browser code and styles are built with Vite into `.public/`. The build is configured in [vite.config.js](https://github.com/DEFRA/trade-imports-fish-inspection-fe/blob/main/vite.config.js).

## Build

- `npm run build:frontend` runs `vite build`.
- `prestart` runs the build before `npm start`.
- The Dockerfile runs the build in the development and production build stages.

Vite settings:

- `base` is `/public`. `outDir` is `.public`, and `manifest: true` writes `.public/.vite/manifest.json`.
- Entry points:
  - `src/client/javascripts/application.js`
  - `src/client/stylesheets/application.scss`
  - `src/client/assets.html`
- Sourcemaps are generated.
- SCSS uses `sass-embedded` with load paths including `node_modules`, `src/client/stylesheets`, `src/server`, and the component and partial directories.

## Runtime serving

- Development: Vite runs in middleware mode and serves `/public` (see [routes](routes.md)). `getAssetPath()` returns unhashed paths.
- Production: `.public` is served by `serveStaticFiles`, and `getAssetPath()` resolves hashed names through the manifest.

## JavaScript

[application.js](https://github.com/DEFRA/trade-imports-fish-inspection-fe/blob/main/src/client/javascripts/application.js) initialises the cookie banner and the GOV.UK Frontend components `Button`, `Checkboxes`, `ErrorSummary`, `Radios`, `SkipLink`, and `Tabs`.

For each `.inspection-action-options` radio group in the action form, it shows the first three radio items (`VISIBLE_ACTION_OPTION_COUNT`) and moves the rest into a hidden container behind a "Show more options" button, with a "Show less" button inside. The container starts expanded when one of the extra options is checked. "Show more options" focuses the first extra option. "Show less" unchecks any selected extra option (dispatching a `change` event), collapses the container and refocuses "Show more options".

For each `[data-action-declaration]` or `[data-action-content]` element, the space-separated attribute value lists the `inspection-action` radio values for which it is shown; it is hidden otherwise, and updated on load and on each radio `change`. Selecting any action other than `issue-decision` clears the `documentary-check-outcome` radios.

For each `[data-goods-toggle]` button it hides the rows controlled by `aria-controls`, reveals the button, and toggles the rows and the button's `aria-expanded` and text (`Show more` / `Show less`) on click.

When the URL hash matches an element with `data-results-tab` (the dashboard's `<tab>-results` heading, or an apply or pagination target), the hash is replaced with the tab id before `Tabs` is initialised so that the matching tab is selected. When there is no hash, the tab selected by the server (`.govuk-tabs__list-item--selected`) is used instead. On the first `pageshow`, after a 100 ms delay, the target is scrolled into view and its first link (or the target itself when it has none) is focused. See [Inspection dashboard](inspection-dashboard.md#links-and-anchors).

When a tab link has `data-dashboard-href` and that URL differs from the current page's path or query string, clicking the tab cancels the default tab switch and navigates to that URL with `window.location.assign`. Otherwise the tab switches in place. See [Inspection dashboard](inspection-dashboard.md).

It also updates the dashboard summary cards for the selected tab: for each `.inspection-dashboard__summary-card` it copies `data-count` and `data-href` from the matching `[data-summary-tab]` element into the card's `[data-summary-count]` and `[data-summary-link]`. This runs on load, on tab clicks and on `hashchange`. See [Inspection dashboard](inspection-dashboard.md#quick-filters-and-summary-cards).

[cookies.js](https://github.com/DEFRA/trade-imports-fish-inspection-fe/blob/main/src/client/javascripts/cookies.js) implements consent handling. See [cookie consent](cookie-consent.md).

## Styles

- [application.scss](https://github.com/DEFRA/trade-imports-fish-inspection-fe/blob/main/src/client/stylesheets/application.scss) is the entry point.
- It uses `@use` for `govuk-frontend`, `variables`, `helpers`, `core`, `components`, `partials` and `inspection-dashboard` (the dashboard styles in `_inspection-dashboard.scss`).
- Partials cover variables (`variables/_colours.scss`), core layout (`core/_header.scss` and `core/_main.scss`), helpers (`helpers/_links.scss`), and components (`components/`, which uses the `heading` component styles).
- `_govuk-frontend.scss` imports GOV.UK Frontend.
- Linting: `npm run lint:scss` runs Stylelint over `src/**/*.scss`.
