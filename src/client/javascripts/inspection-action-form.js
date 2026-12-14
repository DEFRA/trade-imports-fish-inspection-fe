import { ErrorSummary } from 'govuk-frontend'
import { initializeActionDraft } from './action-draft.js'

const ARIA_CONTROLS = 'aria-controls'
const ARIA_EXPANDED = 'aria-expanded'
const VISIBLE_ACTION_OPTION_COUNT = 3
const ISSUE_DECISION_ACTION = 'issue-decision'
const CONDITIONAL_VISIBLE_CLASS = 'inspection-action-conditional--visible'
const ENHANCED_FORM_CLASS = 'inspection-action-form--enhanced'
const ACTIONS_REQUIRING_NOTES = new Set([
  'add-note',
  ISSUE_DECISION_ACTION,
  'request-information',
  'request-mmo-advice',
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

    // A checked extra option is hidden with the list, so "Show less" is only
    // offered when no extra option is selected. It would otherwise submit an
    // action the user cannot see.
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
    syncExpanded()
    actionSyncers.push(syncExpanded)
    radios.addEventListener('change', () => {
      less.hidden = hasSelectedExtra()
    })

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
  const enhancedForms = new Set()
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
        declaration.classList.toggle(
          CONDITIONAL_VISIBLE_CLASS,
          actions.includes(selected?.value) && outcomeSelected
        )
      }

      actionRadios.forEach((radio) =>
        radio.addEventListener('change', updateVisibility)
      )
      outcomeRadios.forEach((radio) =>
        radio.addEventListener('change', updateVisibility)
      )
      updateVisibility()
      actionSyncers.push(updateVisibility)
      enhancedForms.add(form)
    })

  // Only marked once every handler is installed, because the stylesheet hides
  // the conditional content for marked forms. Without the mark (script failed
  // or never loaded) the content stays visible and the form remains usable.
  enhancedForms.forEach((form) => form.classList.add(ENHANCED_FORM_CLASS))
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
  summary.setAttribute('data-module', 'govuk-error-summary')
  summary.setAttribute('tabindex', '-1')
  column.append(summary)
  row.append(column)
  document.querySelector('main')?.prepend(row)
  // Initialised once, as GOV.UK Frontend does at startup, so its click handler
  // moves focus to each error's question. Its root is reused for later renders.
  // The instance is not kept because the component works through its root.
  // eslint-disable-next-line no-new
  new ErrorSummary(summary)
  return summary
}

const renderActionErrors = (summary, errors) => {
  const alert = document.createElement('div')
  alert.setAttribute('role', 'alert')
  const title = document.createElement('h2')
  title.className = 'govuk-error-summary__title'
  title.textContent = 'There is a problem'
  const body = document.createElement('div')
  body.className = 'govuk-error-summary__body'
  const list = document.createElement('ul')
  list.className = 'govuk-list govuk-error-summary__list'
  errors.forEach(({ href, text }) => {
    const link = document.createElement('a')
    link.href = href
    link.textContent = text
    const item = document.createElement('li')
    item.append(link)
    list.append(item)
  })
  body.append(list)
  alert.append(title, body)
  summary.replaceChildren(alert)
  summary.setAttribute('tabindex', '-1')
  summary.focus()
}

const initializeActionValidation = (actionForm) => {
  // The character count only warns while typing, so block submission of notes
  // over the limit. Blocking stops the server from validating, so the error
  // summary lists every error the server would report, in one box.
  // Without a limit in the markup, the notes are not checked against one.
  const notesMaxLength =
    Number(actionForm.dataset.notesMaxLength) || Number.POSITIVE_INFINITY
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
    // Kept until the redirected page confirms success, so a submission that never
    // reaches the server (network or CSRF failure) still has the entered notes.
    draft.saveDraftNow()
  }

  actionForm.addEventListener('change', draft.saveDraftNow)
  actionForm.addEventListener('input', draft.saveDraftSoon)
  actionForm.addEventListener('submit', submitActionForm)
  window.addEventListener('pagehide', draft.flushPendingSave)
  // A success banner means the submission was accepted, so the draft is no longer needed.
  if (document.querySelector('[data-action-success]')) {
    draft.clearDraft()
  } else if (document.querySelector('[data-action-errors]')) {
    // Validation errors describe one submission, and a draft from this tab could
    // replace those values and leave the errors pointing at hidden fields. The GET
    // has already consumed the flash record, so the rendered values are saved as the
    // draft instead. That keeps them across a refresh without restoring over the errors.
    draft.saveDraftNow()
  } else {
    draft.restoreDraft(actionSyncers)
  }
  return draft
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
          .querySelectorAll(
            'input[name="documentary-check-outcome"], [data-action-declaration] input[type="checkbox"]'
          )
          .forEach((control) => {
            control.checked = false
          })
      })
    })
}

export const initializeInspectionActionForm = () => {
  const actionSyncers = []
  initializeActionOptions(actionSyncers)
  initializeDeclarations(actionSyncers)
  initializeActionForm(actionSyncers)

  // Going back and forward can restore a checked radio without firing change, and
  // the restore may happen after this script has run, so re-sync on every show.
  if (actionSyncers.length > 0) {
    window.addEventListener('pageshow', () => {
      actionSyncers.forEach((sync) => sync())
    })
  }

  initializeOutcomeReset()
}
