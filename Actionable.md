# Actionable fixes: FISB-16/17 Actions section (from ReviewV2)

Source: the **ReviewV2** section of [ReviewComments.html](./ReviewComments.html).
Branch reviewed: `feature/fisb-17-display-and-capture-actions` (HEAD `4203383`).

This file lists every ReviewV2 item that is still **Open** or has a **suggested fix**, as self-contained tasks for an agent.

> All code below is **suggested and has not been applied or run**. Adapt it to the surrounding code, then run the verification commands at the end. Line numbers refer to HEAD `4203383` and will drift as tasks land.

## Context an agent needs

- Stack: Node + Hapi + Nunjucks + GOV.UK Frontend, with `@hapi/yar` for sessions and `@hapi/crumb` for CSRF. Tests use Vitest. ESM, Prettier style (no semicolons, single quotes).
- Feature: a consignment page at `/inspection/{reference}` has an Actions form that POSTs to `/inspection/{reference}/action`. It is **prototype only**: no DB writes, notifications or workflow changes.
- Key files:
  - [macro.njk](./src/server/common/components/inspection-action-form/macro.njk): form markup
  - [consignment.njk](./src/server/routes/inspection/consignment.njk): macro call site (line ~116)
  - [controller.js](./src/server/routes/home/controller.js): `takeSavedActionRecord`, `deleteSavedActionRecord`, `consignmentActionController`
  - [index.js](./src/server/routes/home/index.js): route registration
  - [inspection-consignment-action-service.js](./src/server/routes/inspection/services/inspection-consignment-action-service.js): server validation
  - [inspection-action-form.js](./src/client/javascripts/inspection-action-form.js): client behaviour (options toggle, declarations, draft storage, validation, sign-out clearing)
  - [application.js](./src/client/javascripts/application.js): entry point
  - [application.test.js](./src/client/javascripts/application.test.js): client tests (they use hand-built fake DOM objects, so check them when changing client behaviour)
  - [controller.test.js](./src/server/routes/home/controller.test.js): server tests. Helpers: `signInAs(mockUser)` returns `{ cookie }`, and `cookiesFor(...)` builds a cookie header.
  - [_inspection-dashboard.scss](./src/client/stylesheets/_inspection-dashboard.scss): styles
- Update the docs when behaviour changes: [docs/inspection-dashboard.md](./docs/inspection-dashboard.md), [docs/routes.md](./docs/routes.md), [docs/client-assets.md](./docs/client-assets.md).

## Task index and suggested order

| ID                                                                             | Priority                | Title                                                               | Depends on                                       |
| ------------------------------------------------------------------------------ | ----------------------- | ------------------------------------------------------------------- | ------------------------------------------------ |
| [T1](#t1-enforce-the-notes-length-limit-on-the-server-n1)                      | High                    | Enforce the notes length limit on the server (N1)                   | none                                             |
| [T2](#t2-make-show-less-safe-when-an-extra-option-is-selected-n2)              | High                    | "Show less" must not hide a checked option (N2)                     | none                                             |
| [T3](#t3-hide-conditional-content-before-js-runs-c1)                           | High                    | Hide conditional content before JS runs (C1)                        | none                                             |
| [T4](#t4-stop-writing-the-session-on-every-consignment-view-n4)                | Medium                  | Stop writing the session on every consignment view (N4)             | none                                             |
| [T5](#t5-remove-client-side-validation-and-the-innerhtml-error-summary-n5--n7) | Medium                  | Remove client-side validation and the `innerHTML` summary (N5 + N7) | T1                                               |
| [T6](#t6-untick-hidden-declarations-when-the-action-changes-c4)                | Low                     | Untick hidden declarations on action change (C4)                    | none                                             |
| [T7](#t7-encode-the-reference-in-the-redirect-and-form-action-s4)              | Low                     | Encode the reference in URLs (S4)                                   | none                                             |
| [T8](#t8-add-csrf-and-unauthenticated-post-tests-s5)                           | Low                     | Missing-crumb / unauthenticated POST tests (S5)                     | none                                             |
| [T9](#t9-expire-drafts-and-make-the-sign-out-hook-robust-n3)                   | Low                     | Draft expiry and robust sign-out hook (N3)                          | none                                             |
| [T10](#t10-move-the-demo-notice-out-of-the-radios-hint-c7)                     | Low                     | Move the demo notice out of the radios hint (C7)                    | none                                             |
| [T11](#t11-macro-options-object-and-naming-clean-up-p4)                        | Low                     | Macro options object, rename `referred-to-mmo` (P4)                 | do before T1 and T3 if combining, otherwise last |
| [T12](#t12-split-the-client-module-n6)                                         | Low                     | Split the client module (N6)                                        | T5                                               |
| [T13](#t13-success-feedback-after-submit-c5)                                   | Needs product decision  | Success feedback (C5)                                               | decision                                         |
| [T14](#t14-flash-record-shared-across-tabs-n8)                                 | Recommend document only | Flash record shared across tabs (N8)                                | none                                             |

Tip: T11 changes the macro signature, so doing it first avoids editing the call site twice. If T11 is not done first, T1 and T3 need only small changes to the macro (a new parameter).

---

## T1. Enforce the notes length limit on the server (N1)

**Severity:** Medium (security / robustness)

**Files:** the action service, [index.js](./src/server/routes/home/index.js), the macro, the controller, the service tests and [controller.test.js](./src/server/routes/home/controller.test.js).

### Issue

The 1,500-character limit exists only in the macro (`{% set notesMaxLength = 1500 %}`) and in a client-side check in [inspection-action-form.js](./src/client/javascripts/inspection-action-form.js) (`isNotesOverLimit`). The server only trims notes. With JS off, or with a crafted request, anything up to hapi's default 1 MB payload is accepted, stored in the session (Redis in production) and echoed into the page. `govukCharacterCount` only warns visually; it does not set a native `maxlength`.

### Resolution

1. Define the limit once on the server, validate it, and pass it to the view.
2. Cap the route payload size.

**Service**

```js
// inspection-consignment-action-service.js
export const NOTES_MAX_LENGTH = 1500

const validationRules = [
  // ...outcome rule first (unchanged)...
  {
    isInvalid: ({ notes }) => notes.length > NOTES_MAX_LENGTH,
    error: {
      name: 'inspection-action-notes',
      text: `Notes must be ${NOTES_MAX_LENGTH} characters or fewer`
    }
  }
  // ...existing "Enter notes about this action" rule (unchanged)...
]
```

The two notes rules cannot both fire (empty notes cannot exceed the limit). Keep them adjacent so the error order still matches page order.

**Route payload cap**, in [index.js](./src/server/routes/home/index.js):

```js
{
  method: 'POST',
  path: '/inspection/{reference}/action',
  options: { payload: { maxBytes: 32 * 1024 } }, // 1,500 chars is at most ~6 KB in UTF-8; the rest is crumb + returnUrl
  ...consignmentActionController
},
```

(Check that the spread of `consignmentActionController` does not already define `options`.) An oversized body returns 413, which the existing `catchAll` error handler renders.

**View:** use the same constant in the page instead of the hard-coded `1500`. Pass `notesMaxLength: NOTES_MAX_LENGTH` in `renderConsignment` and into the macro as a parameter (or option, see T11), and replace `{% set notesMaxLength = 1500 %}` with that parameter.

### Tests to add

```js
// inspection-consignment-action-service.test.js
test('rejects notes longer than the limit', () => {
  const errors = validateConsignmentAction({
    action: 'add-note',
    notes: 'a'.repeat(NOTES_MAX_LENGTH + 1)
  })
  expect(errors).toEqual([
    {
      name: 'inspection-action-notes',
      text: `Notes must be ${NOTES_MAX_LENGTH} characters or fewer`
    }
  ])
})

test('accepts notes exactly at the limit', () => {
  expect(
    validateConsignmentAction({
      action: 'add-note',
      notes: 'a'.repeat(NOTES_MAX_LENGTH)
    })
  ).toEqual([])
})
```

Also add a controller test that POSTs over-limit notes (with a valid crumb) and expects the redirect back with the error summary, using the pattern in the existing "keeps the submitted action form values when the submission has errors" test. Keep the existing test that asserts `data-maxlength="1500"`.

### Acceptance

- A POST with 1,501 characters of notes is rejected with the message above and the typed text is kept on the redirect.
- A POST larger than the payload cap returns 413.
- The limit is defined in one place on the server.

---

## T2. Make "Show less" safe when an extra option is selected (N2)

**Severity:** Medium (can submit an action the user cannot see)

**File:** [inspection-action-form.js](./src/client/javascripts/inspection-action-form.js), `initializeActionOptions` (around lines 64-91), and the matching test in [application.test.js](./src/client/javascripts/application.test.js) ("keeps a selected additional action when Show less is clicked").

### Issue

The `less` handler now only calls `setExpanded(false)`. If an extra option (e.g. "Refer to enforcement") is checked, it is hidden but remains checked and submittable. On the next `pageshow`, `syncExpanded` re-expands the list, so behaviour is also inconsistent. This conflicts with the AC (one visible, selectable action).

### Resolution (recommended: no silent data loss)

Do not offer "Show less" while one of the extra options is selected. The user must pick a different option first.

```js
const hasSelectedExtra = () =>
  additionalItems.some((item) => item.querySelector('input:checked'))

const setExpanded = (expanded) => {
  extra.hidden = !expanded
  more.hidden = expanded
  less.hidden = hasSelectedExtra()
  more.setAttribute(ARIA_EXPANDED, String(expanded))
  less.setAttribute(ARIA_EXPANDED, String(expanded))
}

const syncExpanded = () => setExpanded(hasSelectedExtra())

// Selecting any action (primary or extra) changes whether "Show less" is allowed.
radios.addEventListener('change', () => {
  less.hidden = hasSelectedExtra()
})
```

The `less` click handler can stay as it is (it is unreachable while an extra is selected).

If product prefers collapsing with a visible consequence, the alternative is to uncheck the option and fire `change` (the pre-V2 behaviour) and announce it with an `aria-live` message. Do not hide a checked radio.

### Tests

Replace the "keeps a selected additional action when Show less is clicked" test with: when an extra option is checked, `less.hidden` is `true`; when a primary option is checked, `less.hidden` is `false`. These tests use fake DOM objects, so the fakes need `hidden` and a `change` listener on `radios`.

### Acceptance

A checked additional option is never hidden, and "Show less" collapses the list when it is safe.

---

## T3. Hide conditional content before JS runs (C1)

**Severity:** Medium (flash of irrelevant content, and wrong content without JS)

**Files:** the macro, [_inspection-dashboard.scss](./src/client/stylesheets/_inspection-dashboard.scss), `initializeDeclarations` in [inspection-action-form.js](./src/client/javascripts/inspection-action-form.js), and the tests that assert `.hidden` on declarations.

### Issue

The three declarations and two explanatory paragraphs (`data-action-declaration` / `data-action-content`) are rendered visible by the server and hidden by JS after the deferred module loads. Users see a flash of all of them. Without JS they all show all the time, even though only one action applies.

### Resolution (progressive enhancement)

GOV.UK's template already adds `govuk-frontend-supported` to `<body>` in an inline script before first paint (`node_modules/govuk-frontend/dist/govuk/template.njk`, line 35). Use it so that content is hidden only when JS will manage it, and the server renders the selected state.

**Macro:** add a base class and a `--visible` modifier when the matching action is already selected (e.g. after a validation error):

```njk
{% set selectedAction = actionData.action %}
{% set mmoVisible = selectedAction == "request-mmo-advice" %}  {# value after T11; use "referred-to-mmo" until then #}
...
<div class="inspection-action-conditional{% if mmoVisible %} inspection-action-conditional--visible{% endif %}" data-action-content="referred-to-mmo">
```

Do the same for each block. For the multi-action paragraph use `{% set categoryVisible = selectedAction in ["document-under-assessment", "physical-inspection", "appeal-review"] %}`. For the decision declaration also require an outcome:
`selectedAction == "issue-decision" and actionData.outcome`.

**SCSS:**

```scss
.govuk-frontend-supported
  .inspection-action-conditional:not(.inspection-action-conditional--visible) {
  display: none;
}
```

Without JS the class is absent, so everything shows (a safe, if verbose, fallback, and the server re-renders the relevant block with the validation error).

**JS** in `initializeDeclarations`: replace `declaration.hidden = ...` with

```js
declaration.classList.toggle(
  'inspection-action-conditional--visible',
  actions.includes(selected?.value) && outcomeSelected
)
```

(Keep the computation of `actions` and `outcomeSelected` as is.)

**Simpler alternative**, if the service is allowed to require JS: render the HTML `hidden` attribute server-side unless the block's action is selected, and leave the JS as is. Choose this only if product confirms no-JS users are out of scope.

### Tests

- Server (cheerio): with no saved record, every `.inspection-action-conditional` lacks `--visible`; after an invalid `request-information` submission, only that declaration has `--visible`.
- Client: update the tests "shows each action declaration only when its action is selected", "re-syncs action declarations when a restored page is shown again" and any other test asserting `hidden` on declarations to assert the class instead.

### Acceptance

No flash of hidden blocks with JS enabled, and the right block shows after a server-rendered error, with or without JS.

---

## T4. Stop writing the session on every consignment view (N4)

**Severity:** Low-Medium (performance, Redis write per page view)

**File:** [controller.js](./src/server/routes/home/controller.js), `deleteSavedActionRecord` (line ~235).

### Issue

`takeSavedActionRecord` always calls `deleteSavedActionRecord`, which always calls `request.yar.set(...)` or `request.yar.clear(...)`. In `@hapi/yar` both set `_isModified = true` (`node_modules/@hapi/yar/lib/index.js` lines 190 and 207), so every GET of a consignment page causes a session cache write even when nothing was saved. `storeBlank: false` does not prevent this.

### Resolution

Return early when there is nothing to delete:

```js
function deleteSavedActionRecord(request, reference) {
  const saved = request.yar.get(actionDataSessionKey)
  if (!saved || !Object.hasOwn(saved, reference)) {
    return
  }

  const { [reference]: _removed, ...remaining } = saved
  if (Object.keys(remaining).length) {
    request.yar.set(actionDataSessionKey, remaining)
  } else {
    request.yar.clear(actionDataSessionKey)
  }
}
```

If ESLint flags the unused `_removed`, use the existing copy-and-`delete` form after the early return instead.

Do **not** use `request.yar.flash(type)` on the read path: with no message it also marks the session modified (line 219).

### Test

Optional, and narrow because it touches a private field: register a test-only `server.ext('onPreResponse', ...)` that records `request.yar._isModified` for a `GET /inspection/{ref}` with no saved record and asserts it is `false`. Keep the existing tests for the flash behaviour (errors shown once, cleared after a valid submit, cleared on sign-out).

### Acceptance

A consignment GET with no saved record does not modify the session. The flash behaviour is unchanged.

---

## T5. Remove client-side validation and the `innerHTML` summary (N5 + N7)

**Severity:** Low (maintainability and a fragile XSS-sink pattern)

**Depends on:** T1.

**Files:** [inspection-action-form.js](./src/client/javascripts/inspection-action-form.js), the macro (`data-notes-max-length`), `application.test.js`, `docs/client-assets.md`.

### Issue

- **N5:** the client re-implements the full server rule set (`ACTIONS_REQUIRING_NOTES`, `DOCUMENTARY_CHECK_OUTCOMES`, `ACTION_ERROR_RULES`, `getActionErrors` and helpers, about 100 lines). It only runs when notes exceed the limit and can drift from the server messages (branch coverage is only 82%).
- **N7:** `renderActionErrors` builds HTML by string concatenation and assigns `innerHTML`. Today the values are constants, so it is not exploitable, but it is a scanner-flagged sink that becomes XSS if a rule ever includes user input. `Number(dataset.notesMaxLength)` can also be `NaN`, which silently disables the check.

### Resolution (recommended): rely on the server

Once T1 validates length on the server, client-side blocking adds little. The GOV.UK character count already warns while typing. The server returns the **full** error list with the typed values preserved through the flash record, and this also works with JS disabled.

Delete from `inspection-action-form.js`:

- `ACTIONS_REQUIRING_NOTES`, `DOCUMENTARY_CHECK_OUTCOMES`, `ACTION_ERROR_RULES`
- `getFormControls`, `getNotesControl`, `getCheckedValue`, `isDeclarationConfirmed`, `getActionErrors`
- `createActionErrorSummary`, `renderActionErrors`, `initializeActionValidation`
- in `initializeActionForm`: the `validation` variable, and the `submitActionForm` handler can become `actionForm.addEventListener('submit', draft.clearDraft)`
- `data-notes-max-length` on the form in the macro (once nothing reads it)

Remove the corresponding client tests and update the docs. Keep the server tests from T1.

### Alternative (keep client-side blocking)

Keep the code but fix N7 and the `NaN` case:

```js
const renderActionErrors = (summary, errors) => {
  const title = document.createElement('h2')
  title.className = 'govuk-error-summary__title'
  title.textContent = 'There is a problem'

  const list = document.createElement('ul')
  list.className = 'govuk-list govuk-error-summary__list'
  errors.forEach(({ href, text }) => {
    const item = document.createElement('li')
    const link = document.createElement('a')
    link.href = href
    link.textContent = text
    item.append(link)
    list.append(item)
  })

  const body = document.createElement('div')
  body.className = 'govuk-error-summary__body'
  body.append(list)

  const alert = document.createElement('div')
  alert.setAttribute('role', 'alert')
  alert.append(title, body)

  summary.replaceChildren(alert)
  summary.focus()
}

// in initializeActionValidation: an unreadable limit disables the check instead of NaN comparisons
const notesMaxLength = Number(actionForm.dataset.notesMaxLength) || Infinity
```

### Acceptance

- Over-limit notes are rejected with the same message with and without JS, and no `innerHTML` is used for error rendering.
- The client module no longer duplicates server rules (recommended path).

---

## T6. Untick hidden declarations when the action changes (C4)

**Severity:** Low

**File:** `initializeOutcomeReset` in [inspection-action-form.js](./src/client/javascripts/inspection-action-form.js) (line ~449).

### Issue

Changing the action clears the documentary outcome radios but leaves the confirmation checkboxes ticked while hidden. They are saved into the draft, and returning to the action shows the legal confirmation already ticked, which defeats it being a deliberate act. (The server only reads the declaration for the selected action, so there is no server-side impact.)

### Resolution

```js
const DECLARATION_CHECKBOX_SELECTOR =
  '[data-action-declaration] input[type="checkbox"]'

const initializeDependentFieldReset = () => {
  document
    .querySelectorAll('input[name="inspection-action"]')
    .forEach((radio) => {
      radio.addEventListener('change', () => {
        document
          .querySelectorAll(DECLARATION_CHECKBOX_SELECTOR)
          .forEach((checkbox) => {
            checkbox.checked = false
          })
        if (radio.value !== ISSUE_DECISION_ACTION) {
          document
            .querySelectorAll('input[name="documentary-check-outcome"]')
            .forEach((outcome) => {
              outcome.checked = false
            })
        }
      })
    })
}
```

Update the call in `initializeInspectionActionForm`. The radio's own listener runs before the form-level `change` listener (bubbling), so the draft saves the cleared state.

### Tests

Select an action, tick its declaration, select a different action, and assert every declaration checkbox is unchecked. Add a case showing that `restoreDraft` still restores a ticked declaration (it does not dispatch `change`).

---

## T7. Encode the reference in the redirect and form action (S4)

**Severity:** Low (consistency; defence in depth)

**Files:** [controller.js](./src/server/routes/home/controller.js) line ~328, and the macro form `action`.

### Resolution

```js
return h.redirect(
  `/inspection/${encodeURIComponent(consignment.reference)}${query}`
)
```

```njk
<form method="post" action="{{ basePath }}/inspection/{{ reference | urlencode }}/action" ...>
```

Existing references (`GB-IUU-2026-11002`) are unchanged by encoding, so current tests should still pass. Add one assertion if desired.

---

## T8. Add CSRF and unauthenticated POST tests (S5)

**Severity:** Low (regression protection for the new POST route)

**File:** [controller.test.js](./src/server/routes/home/controller.test.js), next to the other action tests.

### Suggested tests

```js
test('rejects an inspection action submitted without a CSRF token', async () => {
  const { cookie } = await signInAs('felixstowe-test')

  const response = await server.inject({
    method: 'POST',
    url: '/inspection/GB-IUU-2026-11002/action',
    headers: { cookie },
    payload: { 'inspection-action': 'archive-notification' }
  })

  expect(response.statusCode).toBe(403)
})

test('redirects an action submitted without a signed-in user to sign-in', async () => {
  const page = await server.inject({ method: 'GET', url: '/mock-auth' })
  const crumb = cheerio.load(page.payload)('input[name="crumb"]').val()

  const response = await server.inject({
    method: 'POST',
    url: '/inspection/GB-IUU-2026-11002/action',
    headers: { cookie: cookiesFor(page) },
    payload: { crumb, 'inspection-action': 'archive-notification' }
  })

  expect(response.statusCode).toBe(302)
  expect(response.headers.location).toBe('/mock-auth')
})
```

(There is already a test for "returns not found when submitting an action for an unknown consignment"; do not duplicate it.)

---

## T9. Expire drafts and make the sign-out hook robust (N3)

**Severity:** Low

**Files:** [inspection-action-form.js](./src/client/javascripts/inspection-action-form.js), [account.njk](./src/server/routes/inspection/account.njk) (line 42), tests.

### Issue

- Drafts are removed only on an explicit sign-out. After a session timeout, notes stay in `sessionStorage` until the tab closes. The owner check stops a _different_ user restoring them but not the same user, or someone with devtools.
- The sign-out listener matches the exact selector `form[action="/sign-out"]`. If the form action ever changes (e.g. a `basePath`), draft clearing silently stops.

### Resolution

**Draft expiry**

```js
const DRAFT_MAX_AGE_MS = 30 * 60 * 1000

// saveDraft
writeDraft(draftKey, {
  owner: draftOwner,
  savedAt: Date.now(),
  values: collectDraftValues(actionForm)
})

// restoreDraft, next to the owner check
const isExpired = !(Date.now() - draft.savedAt < DRAFT_MAX_AGE_MS)
if (!draftOwner || draft.owner !== draftOwner || isExpired) {
  clearDraft()
  return
}
```

(`!(... < ...)` also treats a missing or `NaN` `savedAt` from old-format drafts as expired.) Choose the age with product (the session cookie TTL is in [config.js](./src/config/config.js)).

**Sign-out hook**

```njk
<form method="post" action="/sign-out" data-sign-out-form>
```

```js
if (!event.target?.matches?.('form[data-sign-out-form]')) {
  return
}
```

Update the fake events in the tests that use `form[action="/sign-out"]`.

### Tests

A draft older than the limit is discarded on load. The sign-out form identified by `data-sign-out-form` clears drafts.

---

## T10. Move the demo notice out of the radios hint (C7)

**Severity:** Low (accessibility)

**File:** the macro, around lines 31-35 and 55.

### Issue

A block-level `govukInsetText` is passed as the radios `hint: { html: actionsInset }`, so screen readers announce it as part of the group description for the fieldset.

### Resolution

Render the inset before the radios fieldset (still inside the `<form>`, so the existing test that does `form.find('.govuk-inset-text')` keeps passing), and remove the `hint:` entry:

```njk
<form ...>
  <input type="hidden" name="crumb" value="{{ crumb }}">
  ...
  {{ govukInsetText({
    text: "This form is for demonstration purposes only. Submitting it does not make any changes to the consignment."
  }) }}
  <div id="inspection-action-options" data-action-radios>
    {{ govukRadios({ ... no hint ... }) }}
  </div>
```

Delete the `{% set actionsInset %}` block.

---

## T11. Macro options object and naming clean-up (P4)

**Severity:** Low (maintainability). Best done **first** if T1 and T3 are also in scope.

**Files:** macro, [consignment.njk](./src/server/routes/inspection/consignment.njk), the service, [inspection-action-form.js](./src/client/javascripts/inspection-action-form.js), tests.

### Issues

1. The macro takes seven positional parameters (`basePath, reference, crumb, actionData, errorMap, returnUrl, draftOwner`); T1 would add an eighth.
2. `actionLabels` in the service is a set of action _values_, not labels.
3. The value `referred-to-mmo` does not match its label "Request advice from MMO" or the other verb-style values. It appears only in the macro (lines 61 and 79), the service (lines 15 and 27) and the client module (line 21), and in no tests, so now is the cheapest time to rename.
4. The action list is duplicated between the macro and the service.

### Resolution

**Macro signature**

```njk
{% macro renderInspectionActionForm(options) %}
  {% set reference = options.reference %}
  {% set actionData = options.actionData or {} %}
  {% set errorMap = options.errorMap or {} %}
  ...
  action="{{ options.basePath }}/inspection/{{ reference | urlencode }}/action"
```

**Call site**

```njk
{{ renderInspectionActionForm({
  basePath: '',
  reference: consignment.reference,
  crumb: crumb,
  actionData: actionData,
  errorMap: errorMap,
  returnUrl: dashboardUrl,
  draftOwner: user.id,
  notesMaxLength: notesMaxLength
}) }}
```

**Rename**

- `actionLabels` becomes `validActions`.
- `referred-to-mmo` becomes `request-mmo-advice` in all three files. Also update `docs/inspection-dashboard.md` if the value is mentioned.

**Optional single source of truth:** export an `INSPECTION_ACTIONS = [{ value, label, requiresNotes }]` list from the service. Use it for `validActions`, `actionsRequiringNotes` and the macro's radio items (pass the list into the view), so the action list lives in one place.

### Acceptance

All existing tests pass after the rename; the macro has one `options` argument.

---

## T12. Split the client module (N6)

**Severity:** Low

**Depends on:** T5 (which removes about 120 lines).

### Issue

[inspection-action-form.js](./src/client/javascripts/inspection-action-form.js) (about 480 lines) mixes five concerns. `initializeSignOutDraftClearing` has to run on every page, so the whole module and a `BroadcastChannel` are used on the dashboard, history and evidence pages too. The channel is never closed, and `getFormControls` re-queries the DOM for every lookup.

### Resolution

- Create `action-draft.js` with draft storage and sign-out clearing (`initializeActionDraft`, `removeActionDrafts`, `initializeSignOutDraftClearing`, constants). These stay global.
- Keep `inspection-action-form.js` for the options toggle, declarations and dependent-field reset.
- In [application.js](./src/client/javascripts/application.js):

```js
initializeSignOutDraftClearing()
if (document.querySelector('[data-action-radios]')) {
  initializeInspectionActionForm()
}
```

- Move the matching tests alongside the new module; keep behaviour identical (pure refactor, no test logic changes beyond imports).

---

## T13. Success feedback after submit (C5)

**Status:** needs a product/design decision before implementing.

### Issue

A valid submit silently redirects to `/inspections` ([controller.js](./src/server/routes/home/controller.js) line ~331). Because nothing is saved, the user has no sign that it worked.

### Suggested resolution (if approved)

Set a one-time message and show a GOV.UK notification banner on the dashboard. Use `get` plus an explicit clear rather than `request.yar.flash(...)` on the read path, so no session write happens when there is no message (see T4).

```js
// consignmentActionController, success path
clearActionData(request, consignment.reference)
request.yar.set('inspection-action-success', consignment.reference)
return h.redirect(inspectionsPath)

// homeController handler
const submittedReference = request.yar.get('inspection-action-success')
if (submittedReference) {
  request.yar.clear('inspection-action-success')
}
// pass { actionSubmittedReference: submittedReference } to the view
```

```njk
{% if actionSubmittedReference %}
  {{ govukNotificationBanner({
    type: "success",
    titleText: "Success",
    text: "Action captured for " + actionSubmittedReference + ". This is a prototype, so no changes were made."
  }) }}
{% endif %}
```

Remember to import `govukNotificationBanner` and to clear this key in `clearSignedInState`.

---

## T14. Flash record shared across tabs (N8)

**Status:** recommend documenting rather than fixing.

### Issue

The invalid-submit record is stored under the consignment reference and deleted by whichever tab loads that consignment first. A second tab (or a prefetch) can consume the errors meant for the first tab; the draft fallback keeps the typed values but the error summary can be lost.

### Why not fix

Tying the record to the request with a token (e.g. a `?feedback=<uuid>` query parameter, consumed only when it matches) leaves unconsumed records in the session until sign-out. That undoes the "notes are not retained" goal from S3.

### Resolution

Add a sentence to [docs/inspection-dashboard.md](./docs/inspection-dashboard.md) noting that validation errors are shown once per consignment per session, and that opening the same consignment in two tabs can show them in either.

---

## Product decisions to record on the ticket (not code)

1. Are the extra validation rules (notes required for 7 actions, declarations for decision / request-information / enforcement) intended? The ACs do not list them.
2. Are the extra declarations and the "category only" paragraphs from the prototype intended?
3. Are `sessionStorage` drafts and the one-time server flash acceptable given the "no persistence" out-of-scope line?
4. Success feedback after submit (T13).
5. Should "Show less" be unavailable while an extra option is selected (T2 recommendation), or uncheck with an announcement?
6. Do no-JS users need to be supported (decides which T3 approach to take)?

## Verification (run after each task, and all before finishing)

```powershell
npx vitest run src/client src/server/routes/home src/server/routes/inspection
npx eslint src
npx stylelint "src/**/*.scss"      # if SCSS changed (T3)
npm run format:check               # Prettier
npm test                           # full suite + coverage (as in package.json)
```

Baseline at HEAD `4203383`: 28 test files and 409 tests passing, ESLint clean, coverage 92.4% lines. Do not reduce coverage on `inspection-action-form.js` or the action service.

Manual checks (browser): sign in as `felixstowe-test` and open a consignment.

- Fresh load: no flash of declarations.
- Select "Refer to enforcement" via "Show more options": "Show less" is hidden.
- Paste 1,501 characters into Notes and submit: error shown with the notes kept (also with JS disabled).
- Sign out and sign in as another user: the draft is not restored.
