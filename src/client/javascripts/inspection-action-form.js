const ARIA_CONTROLS = 'aria-controls'
const ARIA_EXPANDED = 'aria-expanded'
const VISIBLE_ACTION_OPTION_COUNT = 3

// Browsers don't restore form values on refresh because views are sent with
// Cache-Control: no-store, so keep the in-progress action form in this tab's
// sessionStorage. It is removed when the form is submitted.
const ACTION_DRAFT_KEY_PREFIX = 'inspection-action-draft:'
const DRAFT_SAVE_DELAY_MS = 250
const ACTIONS_REQUIRING_NOTES = new Set([
  'add-note',
  'issue-decision',
  'request-information',
  'referred-to-mmo',
  'refer-to-enforcement',
  'physical-inspection',
  'appeal-review'
])
const DOCUMENTARY_CHECK_OUTCOMES = new Set([
  'satisfactory',
  'satisfactory-following-intervention',
  'not-satisfactory'
])

const initializeActionOptions = (actionSyncers) => {
  document.querySelectorAll('.inspection-action-options').forEach((radios) => {
    const additionalItems = Array.from(radios.children)
      .filter((item) => item.classList.contains('govuk-radios__item'))
      .slice(VISIBLE_ACTION_OPTION_COUNT)

    if (additionalItems.length === 0) {
      return
    }

    const extra = document.createElement('div')
    extra.id = `${radios.closest('[data-action-radios]').id}-additional`

    const divider = document.createElement('hr')
    divider.className =
      'govuk-section-break govuk-section-break--m govuk-section-break--visible'

    const more = document.createElement('button')
    more.type = 'button'
    more.className = 'govuk-link inspection-action-options__toggle'
    more.textContent = 'Show more options'
    more.setAttribute(ARIA_CONTROLS, extra.id)

    const less = document.createElement('button')
    less.type = 'button'
    less.className = more.className
    less.textContent = 'Show less'
    less.setAttribute(ARIA_CONTROLS, extra.id)

    extra.append(divider, ...additionalItems, less)
    radios.append(more, extra)

    const setExpanded = (expanded) => {
      extra.hidden = !expanded
      more.hidden = expanded
      more.setAttribute(ARIA_EXPANDED, String(expanded))
      less.setAttribute(ARIA_EXPANDED, String(expanded))
    }

    const syncExpanded = () =>
      setExpanded(
        additionalItems.some((item) => item.querySelector('input:checked'))
      )
    syncExpanded()
    actionSyncers.push(syncExpanded)

    more.addEventListener('click', () => {
      setExpanded(true)
      const selectedItem = additionalItems.find((item) =>
        item.querySelector('input:checked')
      )
      const focusItem = selectedItem ?? additionalItems[0]
      focusItem.querySelector('input').focus()
    })

    less.addEventListener('click', () => {
      setExpanded(false)
      more.focus()
    })
  })
}

const initializeDeclarations = (actionSyncers) => {
  document
    .querySelectorAll('[data-action-declaration], [data-action-content]')
    .forEach((declaration) => {
      const form = declaration.closest('form')
      const actionRadios = form.querySelectorAll(
        'input[name="inspection-action"]'
      )
      const requiresOutcome = 'requiresOutcome' in declaration.dataset
      const outcomeRadios = requiresOutcome
        ? form.querySelectorAll('input[name="documentary-check-outcome"]')
        : []
      const updateVisibility = () => {
        const actions = (
          declaration.dataset.actionDeclaration ||
          declaration.dataset.actionContent
        ).split(' ')
        const selected = Array.from(actionRadios).find((radio) => radio.checked)
        const outcomeSelected =
          !requiresOutcome || Array.from(outcomeRadios).some((r) => r.checked)
        declaration.hidden =
          !actions.includes(selected?.value) || !outcomeSelected
      }

      actionRadios.forEach((radio) =>
        radio.addEventListener('change', updateVisibility)
      )
      outcomeRadios.forEach((radio) =>
        radio.addEventListener('change', updateVisibility)
      )
      updateVisibility()
      actionSyncers.push(updateVisibility)
    })
}

const initializeActionDraft = (actionForm) => {
  const draftKey = `${ACTION_DRAFT_KEY_PREFIX}${window.location.pathname}`
  const draftControlSelector =
    'input[type="radio"], input[type="checkbox"], textarea'
  const readDraft = () => {
    try {
      return JSON.parse(window.sessionStorage.getItem(draftKey))
    } catch {
      return null
    }
  }
  const saveDraft = () => {
    const draft = {}
    actionForm.querySelectorAll(draftControlSelector).forEach((control) => {
      if (control.tagName === 'TEXTAREA' || control.checked) {
        draft[control.name] = control.value
      }
    })
    try {
      window.sessionStorage.setItem(draftKey, JSON.stringify(draft))
    } catch {
      // Storage can be unavailable; the form then behaves as before.
    }
  }
  const restoreDraft = (actionSyncers) => {
    const draft = readDraft()
    if (!draft) {
      return
    }
    actionForm.querySelectorAll(draftControlSelector).forEach((control) => {
      if (control.tagName === 'TEXTAREA') {
        control.value = draft[control.name] ?? ''
      } else {
        control.checked = draft[control.name] === control.value
      }
    })
    actionSyncers.forEach((sync) => sync())
  }

  // Typing saves after a short pause rather than on every keystroke, because
  // sessionStorage writes are synchronous.
  let pendingSaveTimer = null
  const cancelPendingSave = () => {
    clearTimeout(pendingSaveTimer)
    pendingSaveTimer = null
  }
  const saveDraftSoon = () => {
    cancelPendingSave()
    pendingSaveTimer = setTimeout(saveDraft, DRAFT_SAVE_DELAY_MS)
  }
  const saveDraftNow = () => {
    cancelPendingSave()
    saveDraft()
  }
  const flushPendingSave = () => {
    if (pendingSaveTimer !== null) {
      saveDraftNow()
    }
  }

  const clearDraft = () => {
    cancelPendingSave()
    try {
      window.sessionStorage.removeItem(draftKey)
    } catch {
      // Nothing was stored if storage is unavailable.
    }
  }

  return {
    clearDraft,
    restoreDraft,
    saveDraftNow,
    saveDraftSoon,
    flushPendingSave
  }
}

const initializeActionValidation = (actionForm) => {
  // The character count only warns while typing, so block submission of notes
  // over the limit. Blocking stops the server from validating, so the error
  // summary lists every error the server would report, in one box.
  const notesMaxLength = Number(actionForm.dataset.notesMaxLength)
  const getNotesControl = () =>
    Array.from(actionForm.querySelectorAll('textarea')).find(
      (control) => control.name === 'inspection-action-notes'
    )
  const getFormControls = () =>
    Array.from(actionForm.querySelectorAll('input, textarea'))
  const getCheckedValue = (name) =>
    getFormControls().find(
      (control) => control.name === name && control.checked
    )?.value ?? ''
  const isDeclarationConfirmed = (name) =>
    getFormControls().some(
      (control) =>
        control.name === name &&
        control.checked &&
        control.value === 'confirmed'
    )
  // Mirrors the validation rules in inspection-consignment-action-service.js.
  const getActionErrors = () => {
    const action = getCheckedValue('inspection-action')
    const outcome = getCheckedValue('documentary-check-outcome')
    const hasOutcome = DOCUMENTARY_CHECK_OUTCOMES.has(outcome)
    const notes = (getNotesControl()?.value ?? '').trim()
    const errors = []
    // Listed in page order, so the summary matches the order of the fields.
    if (!action) {
      errors.push({
        href: '#inspection-action',
        text: 'Select what you would like to do'
      })
    }
    if (action === 'issue-decision' && !hasOutcome) {
      errors.push({
        href: '#documentary-check-outcome',
        text: 'Select the documentary check outcome'
      })
    }
    if (notes.length > notesMaxLength) {
      errors.push({
        href: '#inspection-action-notes',
        text: `Notes must be ${notesMaxLength} characters or fewer`
      })
    } else if (ACTIONS_REQUIRING_NOTES.has(action) && !notes) {
      errors.push({
        href: '#inspection-action-notes',
        text: 'Enter notes about this action'
      })
    }
    if (
      action === 'request-information' &&
      !isDeclarationConfirmed('inspection-information-declaration')
    ) {
      errors.push({
        href: '#inspection-information-declaration',
        text: 'Confirm that the importer will be notified and can see your notes'
      })
    }
    // The confirmation checkbox only appears once an outcome is selected.
    if (
      action === 'issue-decision' &&
      hasOutcome &&
      !isDeclarationConfirmed('inspection-decision-declaration')
    ) {
      errors.push({
        href: '#inspection-decision-declaration',
        text: 'Confirm that you are recording the outcome and sharing the decision with the importer'
      })
    }
    if (
      action === 'refer-to-enforcement' &&
      !isDeclarationConfirmed('inspection-enforcement-declaration')
    ) {
      errors.push({
        href: '#inspection-enforcement-declaration',
        text: 'Confirm that this only changes the category and does not start enforcement action'
      })
    }
    return errors
  }
  // Reuses the server error summary when the page already has one, so only one
  // error box is shown.
  let actionErrorSummary = null
  const showActionErrors = (errors) => {
    if (!actionErrorSummary) {
      actionErrorSummary = document.querySelector('[data-action-errors]')
    }
    if (!actionErrorSummary) {
      const row = document.createElement('div')
      row.setAttribute('class', 'govuk-grid-row')
      const column = document.createElement('div')
      column.setAttribute('class', 'govuk-grid-column-full')
      actionErrorSummary = document.createElement('div')
      actionErrorSummary.setAttribute('class', 'govuk-error-summary')
      actionErrorSummary.setAttribute('tabindex', '-1')
      column.append(actionErrorSummary)
      row.append(column)
      document.querySelector('main')?.prepend(row)
    }
    const items = errors
      .map(({ href, text }) => `<li><a href="${href}">${text}</a></li>`)
      .join('')
    actionErrorSummary.innerHTML = `<div role="alert"><h2 class="govuk-error-summary__title">There is a problem</h2><div class="govuk-error-summary__body"><ul class="govuk-list govuk-error-summary__list">${items}</ul></div></div>`
    actionErrorSummary.focus()
  }
  const isNotesOverLimit = () =>
    (getNotesControl()?.value.length ?? 0) > notesMaxLength

  return {
    isNotesOverLimit,
    showActionErrors: () => showActionErrors(getActionErrors())
  }
}

const initializeActionForm = (actionSyncers) => {
  const actionForm = document
    .querySelector('[data-action-radios]')
    ?.closest('form')
  if (!actionForm) {
    return
  }

  const draft = initializeActionDraft(actionForm)
  const validation = initializeActionValidation(actionForm)
  const submitActionForm = (event) => {
    if (validation.isNotesOverLimit()) {
      event.preventDefault()
      validation.showActionErrors()
      return
    }
    draft.clearDraft()
  }

  actionForm.addEventListener('change', draft.saveDraftNow)
  actionForm.addEventListener('input', draft.saveDraftSoon)
  actionForm.addEventListener('submit', submitActionForm)
  window.addEventListener('pagehide', draft.flushPendingSave)
  // Validation errors describe the last submitted values, which are shared by all
  // tabs for this consignment. A draft from this tab could replace those values
  // and leave the errors pointing at hidden fields, so the server state wins.
  if (document.querySelector('[data-action-errors]')) {
    draft.clearDraft()
  } else {
    draft.restoreDraft(actionSyncers)
  }
}

// Drafts hold a signed-in user's notes, so remove them on sign-out rather than
// leaving them in this tab's sessionStorage for the next user. The sign-out form
// is on a different page from the action form, so this runs on every page.
const initializeSignOutDraftClearing = () => {
  document.addEventListener('submit', (event) => {
    if (!event.target?.matches?.('form[action="/sign-out"]')) {
      return
    }
    try {
      const keys = []
      for (let index = 0; index < window.sessionStorage.length; index += 1) {
        const key = window.sessionStorage.key(index)
        if (key?.startsWith(ACTION_DRAFT_KEY_PREFIX)) {
          keys.push(key)
        }
      }
      keys.forEach((key) => window.sessionStorage.removeItem(key))
    } catch {
      // Nothing was stored if storage is unavailable.
    }
  })
}

const initializeOutcomeReset = () => {
  document
    .querySelectorAll('input[name="inspection-action"]')
    .forEach((radio) => {
      radio.addEventListener('change', () => {
        if (radio.value === 'issue-decision') {
          return
        }
        document
          .querySelectorAll('input[name="documentary-check-outcome"]')
          .forEach((outcome) => {
            outcome.checked = false
          })
      })
    })
}

export const initializeInspectionActionForm = () => {
  const actionSyncers = []
  initializeActionOptions(actionSyncers)
  initializeDeclarations(actionSyncers)
  initializeActionForm(actionSyncers)
  initializeSignOutDraftClearing()

  // Going back and forward can restore a checked radio without firing change, and
  // the restore may happen after this script has run, so re-sync on every show.
  if (actionSyncers.length > 0) {
    window.addEventListener('pageshow', () => {
      actionSyncers.forEach((sync) => sync())
    })
  }

  initializeOutcomeReset()
}
