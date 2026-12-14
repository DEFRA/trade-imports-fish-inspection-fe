const ARIA_CONTROLS = 'aria-controls'
const ARIA_EXPANDED = 'aria-expanded'
const VISIBLE_ACTION_OPTION_COUNT = 3
const ISSUE_DECISION_ACTION = 'issue-decision'

// Browsers don't restore form values on refresh because views are sent with
// Cache-Control: no-store, so keep the in-progress action form in this tab's
// sessionStorage. It is removed when the form is submitted. Each draft records
// the signed-in user it belongs to, so another user never restores it.
const ACTION_DRAFT_KEY_PREFIX = 'inspection-action-draft:'
const DRAFT_SAVE_DELAY_MS = 250
const DRAFT_CONTROL_SELECTOR =
  'input[type="radio"], input[type="checkbox"], textarea'
// Sign-out clears drafts in every tab, because sessionStorage is per tab.
const SIGN_OUT_CHANNEL_NAME = 'inspection-action-drafts'
const SIGNED_OUT_MESSAGE = 'signed-out'
const ACTIONS_REQUIRING_NOTES = new Set([
  'add-note',
  ISSUE_DECISION_ACTION,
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

const readDraft = (draftKey) => {
  try {
    return JSON.parse(window.sessionStorage.getItem(draftKey))
  } catch {
    return null
  }
}

const writeDraft = (draftKey, draft) => {
  try {
    window.sessionStorage.setItem(draftKey, JSON.stringify(draft))
  } catch {
    // Storage can be unavailable; the form then behaves as before.
  }
}

const collectDraftValues = (actionForm) => {
  const values = {}
  actionForm.querySelectorAll(DRAFT_CONTROL_SELECTOR).forEach((control) => {
    if (control.tagName === 'TEXTAREA' || control.checked) {
      values[control.name] = control.value
    }
  })
  return values
}

const applyDraftValues = (actionForm, values) => {
  actionForm.querySelectorAll(DRAFT_CONTROL_SELECTOR).forEach((control) => {
    if (control.tagName === 'TEXTAREA') {
      control.value = values[control.name] ?? ''
    } else {
      control.checked = values[control.name] === control.value
    }
  })
}

const initializeActionDraft = (actionForm) => {
  const draftKey = `${ACTION_DRAFT_KEY_PREFIX}${window.location.pathname}`
  const draftOwner = actionForm.dataset.draftOwner
  // Set after sign-out, so listeners still attached to this page cannot
  // recreate a draft for the previous user.
  let savingStopped = false
  const saveDraft = () => {
    if (savingStopped) {
      return
    }
    writeDraft(draftKey, {
      owner: draftOwner,
      values: collectDraftValues(actionForm)
    })
  }
  const restoreDraft = (actionSyncers) => {
    const draft = readDraft(draftKey)
    if (!draft) {
      return
    }
    // A draft left by another signed-in user, or in the old format, is stale.
    if (!draftOwner || draft.owner !== draftOwner) {
      clearDraft()
      return
    }
    applyDraftValues(actionForm, draft.values ?? {})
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
  const stopSaving = () => {
    savingStopped = true
    clearDraft()
  }

  return {
    clearDraft,
    stopSaving,
    restoreDraft,
    saveDraftNow,
    saveDraftSoon,
    flushPendingSave
  }
}

// Each rule returns an error for the current form state, or null. They are
// listed in page order, so the summary matches the order of the fields.
const ACTION_ERROR_RULES = [
  ({ action }) =>
    !action && {
      href: '#inspection-action',
      text: 'Select what you would like to do'
    },
  ({ action, hasOutcome }) =>
    action === ISSUE_DECISION_ACTION &&
    !hasOutcome && {
      href: '#documentary-check-outcome',
      text: 'Select the documentary check outcome'
    },
  ({ action, notes, rawNotes, notesMaxLength }) => {
    if (rawNotes.length > notesMaxLength) {
      return {
        href: '#inspection-action-notes',
        text: `Notes must be ${notesMaxLength} characters or fewer`
      }
    } else if (ACTIONS_REQUIRING_NOTES.has(action) && !notes) {
      return {
        href: '#inspection-action-notes',
        text: 'Enter notes about this action'
      }
    } else {
      return null
    }
  },
  ({ action, isConfirmed }) =>
    action === 'request-information' &&
    !isConfirmed('inspection-information-declaration') && {
      href: '#inspection-information-declaration',
      text: 'Confirm that the importer will be notified and can see your notes'
    },
  // The confirmation checkbox only appears once an outcome is selected.
  ({ action, hasOutcome, isConfirmed }) =>
    action === ISSUE_DECISION_ACTION &&
    hasOutcome &&
    !isConfirmed('inspection-decision-declaration') && {
      href: '#inspection-decision-declaration',
      text: 'Confirm that you are recording the outcome and sharing the decision with the importer'
    },
  ({ action, isConfirmed }) =>
    action === 'refer-to-enforcement' &&
    !isConfirmed('inspection-enforcement-declaration') && {
      href: '#inspection-enforcement-declaration',
      text: 'Confirm that this only changes the category and does not start enforcement action'
    }
]

const getFormControls = (actionForm) =>
  Array.from(actionForm.querySelectorAll('input, textarea'))

const getNotesControl = (actionForm) =>
  getFormControls(actionForm).find(
    (control) => control.name === 'inspection-action-notes'
  )

const getCheckedValue = (actionForm, name) =>
  getFormControls(actionForm).find(
    (control) => control.name === name && control.checked
  )?.value ?? ''

const isDeclarationConfirmed = (actionForm, name) =>
  getFormControls(actionForm).some(
    (control) =>
      control.name === name && control.checked && control.value === 'confirmed'
  )

// Mirrors the validation rules in inspection-consignment-action-service.js.
const getActionErrors = (actionForm, notesMaxLength) => {
  const action = getCheckedValue(actionForm, 'inspection-action')
  const rawNotes = getNotesControl(actionForm)?.value ?? ''
  const state = {
    action,
    hasOutcome: DOCUMENTARY_CHECK_OUTCOMES.has(
      getCheckedValue(actionForm, 'documentary-check-outcome')
    ),
    notes: rawNotes.trim(),
    rawNotes,
    notesMaxLength,
    isConfirmed: (name) => isDeclarationConfirmed(actionForm, name)
  }
  return ACTION_ERROR_RULES.map((rule) => rule(state)).filter(Boolean)
}

const createActionErrorSummary = () => {
  const row = document.createElement('div')
  row.setAttribute('class', 'govuk-grid-row')
  const column = document.createElement('div')
  column.setAttribute('class', 'govuk-grid-column-full')
  const summary = document.createElement('div')
  summary.setAttribute('class', 'govuk-error-summary')
  summary.setAttribute('tabindex', '-1')
  column.append(summary)
  row.append(column)
  document.querySelector('main')?.prepend(row)
  return summary
}

const renderActionErrors = (summary, errors) => {
  const items = errors
    .map(({ href, text }) => `<li><a href="${href}">${text}</a></li>`)
    .join('')
  summary.innerHTML = `<div role="alert"><h2 class="govuk-error-summary__title">There is a problem</h2><div class="govuk-error-summary__body"><ul class="govuk-list govuk-error-summary__list">${items}</ul></div></div>`
  summary.focus()
}

const initializeActionValidation = (actionForm) => {
  // The character count only warns while typing, so block submission of notes
  // over the limit. Blocking stops the server from validating, so the error
  // summary lists every error the server would report, in one box.
  const notesMaxLength = Number(actionForm.dataset.notesMaxLength)
  // Reuses the server error summary when the page already has one, so only one
  // error box is shown.
  let actionErrorSummary = null
  const showActionErrors = () => {
    if (!actionErrorSummary) {
      actionErrorSummary =
        document.querySelector('[data-action-errors]') ??
        createActionErrorSummary()
    }
    renderActionErrors(
      actionErrorSummary,
      getActionErrors(actionForm, notesMaxLength)
    )
  }
  const isNotesOverLimit = () =>
    (getNotesControl(actionForm)?.value.length ?? 0) > notesMaxLength

  return {
    isNotesOverLimit,
    showActionErrors
  }
}

const initializeActionForm = (actionSyncers) => {
  const actionForm = document
    .querySelector('[data-action-radios]')
    ?.closest('form')
  if (!actionForm) {
    return null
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
  // and leave the errors pointing at hidden fields. The GET has already consumed
  // the flash record, so the rendered values are saved as the draft instead.
  // That keeps them across a refresh without restoring over the errors.
  if (document.querySelector('[data-action-errors]')) {
    draft.saveDraftNow()
  } else {
    draft.restoreDraft(actionSyncers)
  }
  return draft
}

const removeActionDrafts = () => {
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
}

// Drafts hold a signed-in user's notes, so remove them on sign-out rather than
// leaving them for the next user. The sign-out form is on a different page from
// the action form, so this runs on every page. Other tabs are told through a
// BroadcastChannel, and they also cancel any save that is still pending.
const initializeSignOutDraftClearing = (actionDraft) => {
  const channel =
    typeof window.BroadcastChannel === 'function'
      ? new window.BroadcastChannel(SIGN_OUT_CHANNEL_NAME)
      : null
  const clearOnSignOut = () => {
    removeActionDrafts()
    actionDraft?.stopSaving()
  }
  channel?.addEventListener('message', clearOnSignOut)
  document.addEventListener('submit', (event) => {
    if (!event.target?.matches?.('form[action="/sign-out"]')) {
      return
    }
    clearOnSignOut()
    channel?.postMessage(SIGNED_OUT_MESSAGE)
  })
}

const initializeOutcomeReset = () => {
  document
    .querySelectorAll('input[name="inspection-action"]')
    .forEach((radio) => {
      radio.addEventListener('change', () => {
        if (radio.value === ISSUE_DECISION_ACTION) {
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
  const actionDraft = initializeActionForm(actionSyncers)
  initializeSignOutDraftClearing(actionDraft)

  // Going back and forward can restore a checked radio without firing change, and
  // the restore may happen after this script has run, so re-sync on every show.
  if (actionSyncers.length > 0) {
    window.addEventListener('pageshow', () => {
      actionSyncers.forEach((sync) => sync())
    })
  }

  initializeOutcomeReset()
}
