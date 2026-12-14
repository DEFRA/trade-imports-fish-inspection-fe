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

[application.js](https://github.com/DEFRA/trade-imports-fish-inspection-fe/blob/main/src/client/javascripts/application.js) initialises the cookie banner and the GOV.UK Frontend components `Button`, `CharacterCount`, `Checkboxes`, `ErrorSummary`, `Radios`, `SkipLink`, and `Tabs`.

For each `.inspection-action-options` radio group in the action form, it shows the first three radio items (`VISIBLE_ACTION_OPTION_COUNT`) and moves the rest into a hidden container behind a "Show more options" button, with a "Show less" button inside. The container starts expanded when one of the extra options is checked. "Show more options" focuses the first extra option. "Show less" unchecks any selected extra option (dispatching a `change` event), collapses the container and refocuses "Show more options".

For each `[data-action-declaration]` or `[data-action-content]` element, the space-separated attribute value lists the `inspection-action` radio values for which it is shown; it is hidden otherwise, and updated on load and on each radio `change`. An element with `data-requires-outcome` (the `issue-decision` confirmation) is also hidden until a `documentary-check-outcome` radio is checked. Selecting any action other than `issue-decision` clears the `documentary-check-outcome` radios.

Views are sent with `Cache-Control: no-store`, so browsers do not restore form values on refresh. To compensate, the form containing `[data-action-radios]` keeps a draft in the tab's `sessionStorage` under the key `inspection-action-draft:<pathname>`. On each `change` or `input` event it saves the checked radios and checkboxes and the textarea values, keyed by control name. On load it restores them (checking controls whose saved value matches and setting textarea values), then re-runs the show/hide updates above. The draft is removed when the form is submitted. When the page contains a `[data-action-errors]` element (the validation error summary in `consignment.njk`), the draft is removed instead of restored, so the server-provided submitted values and errors stay consistent. If `sessionStorage` is unavailable or holds invalid JSON, the draft is ignored and the form behaves as normal. Submitting any form whose action is `/sign-out` (on any page) removes every `inspection-action-draft:` entry from `sessionStorage`, so a signed-in user's notes are not left for the next user. On every `pageshow`, the show/hide updates run again, because going back or forward can restore a checked radio without firing `change`.

The form's `data-notes-max-length` attribute (1500) gives the notes limit; the GOV.UK character count only warns while typing. On submit, if the notes are longer than the limit, the script cancels the submission and shows a single "There is a problem" error summary (reusing `[data-action-errors]` when present, otherwise prepending one to `main`) and focuses it. The summary lists "Notes must be 1500 characters or fewer" plus every other error the client-side copy of the server rules finds (see [Consignment actions](inspection-dashboard.md#consignment-actions)). Notes within the limit are not validated in the browser; the form is submitted and the server validates it.

For each `[data-goods-toggle]` button (the Goods table and the extra commodity codes) it hides the element controlled by `aria-controls`, reveals the button, and toggles the rows and the button's `aria-expanded` and text (`Show more` / `Show less`) on click.

For each `[data-inspection-search]` container, `application.js` calls `initializeInspectionSearches()` from [inspection-search.js](https://github.com/DEFRA/trade-imports-fish-inspection-fe/blob/main/src/client/javascripts/inspection-search.js), which provides accessible reference and importer suggestions: matches are case-insensitive, the matching text is highlighted, suggestions are refreshed on input, focus and click, Up/Down arrow keys move through suggestions (wrapping around, and reopening a closed list), Enter selects the active one, and Escape, Tab (which keeps its default focus behaviour) or clicking outside closes the list. Selecting a suggestion submits the form. The clear-search button empties the input, refocuses it and submits the form; a live region (`[data-search-status]`) announces the number of suggestions. The script does not submit the form when other controls, such as the sort control, change; the user applies those changes with the form's submit button.

When a date filter has validation errors, the script focuses `[data-inspection-error-summary]` and does not subsequently move focus to the results. Otherwise, when the URL hash matches an element with `data-results-tab` (a pagination target, or a `<tab>-results` heading from an older link), the hash is replaced with the tab id before `Tabs` is initialised so that the matching tab is selected. When there is no hash, or the hash is `<tab>-results` for the server-selected tab but that heading is missing, the tab selected by the server (`.govuk-tabs__list-item--selected`) is used instead. For results and pagination targets, on the first `pageshow`, after a 100 ms delay, the target is scrolled into view and its first link (or the target itself when it has none) is focused. Once `Tabs` has initialised, the script removes dashboard-owned hashes (a dashboard tab id from a `.govuk-tabs__tab` with `data-dashboard-href`, a `data-results-tab` target, or the tab hash it set itself) from the URL, so reloads, history entries and sign-in redirects do not jump to a panel. Because the fragment may have chosen the tab, the script also writes the selected dashboard tab to the `tab` query parameter when it differs from the current `tab` value and either `tab` is already present or the selected tab is not `active`. It also does this when the completed tab is selected while the URL has `filter-status` or `quick-filter=in-progress` (filters the completed tab does not support); in that case `filter-status` and `quick-filter=in-progress` are dropped from the rewritten query, and other `quick-filter` values are kept. The rewritten URL is applied with `history.replaceState`, preserving the other query parameters. A tab-only hash (`#active` or `#completed`) from an older link scrolls back to the top on the first `pageshow`, unless the page is restored from the back-forward cache. Other fragments, such as consignment section anchors (`#evidence-heading`), are left unchanged so deep links land on the intended section. See [Inspection dashboard](inspection-dashboard.md#links-and-anchors).

When the page has dashboard tabs, the script also listens for the viewport crossing the GOV.UK tablet breakpoint (the `--govuk-breakpoint-tablet` CSS custom property, via `matchMedia`). When the viewport becomes at least that wide, then on the next animation frame it works out the tab to restore: the current URL fragment when it is a dashboard tab id (set by keyboard or click navigation, so newer than the query, which is only written on load), otherwise the `tab` query parameter. If that names a dashboard tab that is not the currently selected one and its link exists, it clicks that tab's link to restore it. While doing this, the click only updates the summary cards and consignment return links (it does not trigger the `data-dashboard-href` navigation described below).

After the URL clean-up above, `updateConsignmentReturnLinks(tab)` runs for the selected dashboard tab (the tab chosen from the fragment, otherwise the server-selected tab). It does nothing when `tab` is not a dashboard tab id. Otherwise, for each `[data-dashboard-return-link]` (the consignment reference links) it sets the link's `returnUrl` query parameter to the current page's path and a query string, with `tab` set to the given tab when `tab` is already in the query or the tab is not `active`. The query string comes from the query the page loaded with (captured before any address bar rewrite) when the given tab is the tab that query selected (`completed` when `tab=completed`, otherwise `active`), and from the current address bar query for any other tab. This keeps the filters the server applied to the initial tab, such as an active `filter-status`, in return links back to that tab after the address bar is rewritten for the other tab. For the completed tab it also drops `filter-status` and `quick-filter=in-progress`, keeping other `quick-filter` values. The consignment "Back" link therefore returns to the dashboard on the tab being viewed, even when the address bar has not changed. Other parts of the link (path and fragment) are kept. The function runs again on each tab click and on `hashchange`. See [Inspection dashboard](inspection-dashboard.md#consignment-detail).

It also updates the dashboard summary cards for the selected tab (`active` or `completed`), on load and on later tab changes: for each `.inspection-dashboard__summary-card` it copies `data-count` and `data-href` from the matching `[data-summary-tab]` element into the card's `[data-summary-count]` and `[data-summary-link]`. On a click on a tab link with `data-dashboard-href`, when that href has a different path or query string from the current URL, the default tab switch is cancelled and the browser navigates to the href (a full reload). Otherwise the summary cards and consignment return links update on the click. They also update on `hashchange`. See [Inspection dashboard](inspection-dashboard.md#quick-filters-and-summary-cards).

[cookies.js](https://github.com/DEFRA/trade-imports-fish-inspection-fe/blob/main/src/client/javascripts/cookies.js) implements consent handling. See [cookie consent](cookie-consent.md).

## Styles

- [application.scss](https://github.com/DEFRA/trade-imports-fish-inspection-fe/blob/main/src/client/stylesheets/application.scss) is the entry point.
- It uses `@use` for `govuk-frontend`, `variables`, `helpers`, `core`, `components`, `partials` and `inspection-dashboard` (the dashboard styles in `_inspection-dashboard.scss`).
- Partials cover variables (`variables/_colours.scss`), core layout (`core/_header.scss` and `core/_main.scss`), helpers (`helpers/_links.scss`), and components (`components/`, which uses the `heading` component styles).
- `_govuk-frontend.scss` imports GOV.UK Frontend.
- Linting: `npm run lint:scss` runs Stylelint over `src/**/*.scss`.
