import {
  createAll,
  Button,
  CharacterCount,
  Checkboxes,
  ErrorSummary,
  Radios,
  SkipLink,
  Tabs
} from 'govuk-frontend'
import cookies from './cookies.js'
import { initializeInspectionSearches } from './inspection-search.js'

const ARIA_CONTROLS = 'aria-controls'
const ARIA_EXPANDED = 'aria-expanded'
const VISIBLE_ACTION_OPTION_COUNT = 3
const TAB_SELECTOR = '.govuk-tabs__tab'
const TAB_PARAM = 'tab'
const ACTIVE_TAB = 'active'
const COMPLETED_TAB = 'completed'
const FILTER_STATUS_PARAM = 'filter-status'
const QUICK_FILTER_PARAM = 'quick-filter'
const IN_PROGRESS_QUICK_FILTER = 'in-progress'

cookies.init()

document.querySelectorAll('[data-goods-toggle]').forEach((button) => {
  const goodsRows = document.getElementById(button.getAttribute(ARIA_CONTROLS))
  if (!goodsRows) {
    return
  }

  goodsRows.hidden = true
  button.hidden = false
  button.addEventListener('click', () => {
    const isExpanded = button.getAttribute(ARIA_EXPANDED) === 'true'
    goodsRows.hidden = isExpanded
    button.setAttribute(ARIA_EXPANDED, String(!isExpanded))
    button.textContent = isExpanded ? 'Show more' : 'Show less'
  })
})

const actionSyncers = []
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

// Browsers don't restore form values on refresh because views are sent with
// Cache-Control: no-store, so keep the in-progress action form in this tab's
// sessionStorage. It is removed when the form is submitted.
const ACTION_DRAFT_KEY_PREFIX = 'inspection-action-draft:'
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
const actionForm = document
  .querySelector('[data-action-radios]')
  ?.closest('form')
if (actionForm) {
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
  const restoreDraft = () => {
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

  const clearDraft = () => {
    try {
      window.sessionStorage.removeItem(draftKey)
    } catch {
      // Nothing was stored if storage is unavailable.
    }
  }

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
    const notes = (getNotesControl()?.value ?? '').trim()
    const errors = []
    if (!action) {
      errors.push({
        href: '#inspection-action',
        text: 'Select what you would like to do'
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
      action === 'refer-to-enforcement' &&
      !isDeclarationConfirmed('inspection-enforcement-declaration')
    ) {
      errors.push({
        href: '#inspection-enforcement-declaration',
        text: 'Confirm that this only changes the category and does not start enforcement action'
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
    const hasOutcome = DOCUMENTARY_CHECK_OUTCOMES.has(outcome)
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
    if (action === 'issue-decision' && !hasOutcome) {
      errors.push({
        href: '#documentary-check-outcome',
        text: 'Select the documentary check outcome'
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
  const submitActionForm = (event) => {
    const notes = getNotesControl()
    if (notes && notes.value.length > notesMaxLength) {
      event.preventDefault()
      showActionErrors(getActionErrors())
      return
    }
    clearDraft()
  }

  actionForm.addEventListener('change', saveDraft)
  actionForm.addEventListener('input', saveDraft)
  actionForm.addEventListener('submit', submitActionForm)
  // Validation errors describe the last submitted values, which are shared by all
  // tabs for this consignment. A draft from this tab could replace those values
  // and leave the errors pointing at hidden fields, so the server state wins.
  if (document.querySelector('[data-action-errors]')) {
    clearDraft()
  } else {
    restoreDraft()
  }
}

// Drafts hold a signed-in user's notes, so remove them on sign-out rather than
// leaving them in this tab's sessionStorage for the next user. The sign-out form
// is on a different page from the action form, so this runs on every page.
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

// Going back and forward can restore a checked radio without firing change, and
// the restore may happen after this script has run, so re-sync on every show.
if (actionSyncers.length > 0) {
  window.addEventListener('pageshow', () => {
    actionSyncers.forEach((sync) => sync())
  })
}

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

createAll(Button)
createAll(CharacterCount)
createAll(Checkboxes)
createAll(ErrorSummary)
createAll(Radios)
createAll(SkipLink)

const getSelectedTab = () => {
  const href = document
    .querySelector(`.govuk-tabs__list-item--selected ${TAB_SELECTOR}`)
    ?.getAttribute('href')
  return href?.split('#').pop()
}

// The address bar may be rewritten for the selected tab, so keep the query the
// server applied to the initial tab for return links back to that tab.
const initialSearchParams = new URL(window.location.href).searchParams
const initialQueryTab =
  initialSearchParams.get(TAB_PARAM) === COMPLETED_TAB
    ? COMPLETED_TAB
    : ACTIVE_TAB

// The completed tab rejects the in-progress filters, so they must never be restored.
const withoutCompletedRejectedFilters = (searchParams, tab) => {
  const result = new URLSearchParams()
  for (const [name, value] of searchParams) {
    const isRejected =
      tab === COMPLETED_TAB &&
      (name === FILTER_STATUS_PARAM ||
        (name === QUICK_FILTER_PARAM && value === IN_PROGRESS_QUICK_FILTER))
    if (!isRejected) {
      result.append(name, value)
    }
  }
  return result
}

const hashId = window.location.hash.slice(1)
const hashTarget = document.getElementById(hashId)
const resultsTab = hashTarget?.dataset.resultsTab
const serverTab = getSelectedTab()

// GOV.UK Tabs falls back to the first tab when the hash has no matching target.
// Validation can suppress the selected tab's results heading, so use the server tab in that case.
const missingResultsHeading = !hashTarget && hashId === `${serverTab}-results`
const initialTab =
  resultsTab || ((!hashId || missingResultsHeading) && serverTab)
if (initialTab) {
  window.history.replaceState(window.history.state, '', `#${initialTab}`)
}
createAll(Tabs)

// Only dashboard fragments are cleaned up; other pages (such as consignment
// sections) keep their fragments so deep links still land on the intended section.
const dashboardTabIds = Array.from(document.querySelectorAll(TAB_SELECTOR))
  .filter((tabLink) => tabLink.dataset.dashboardHref)
  .map((tabLink) => tabLink.getAttribute('href').split('#').pop())
const isDashboardTabFragment = dashboardTabIds.includes(hashId)
let isRestoringResponsiveTab = false

if (dashboardTabIds.length) {
  const breakpoint = window
    .getComputedStyle(document.documentElement)
    .getPropertyValue('--govuk-breakpoint-tablet')
    .trim()
  const tabsMediaQuery = window.matchMedia(`(min-width: ${breakpoint})`)
  tabsMediaQuery.addEventListener('change', ({ matches }) => {
    if (!matches) {
      return
    }

    window.requestAnimationFrame(() => {
      // A tab fragment (set by keyboard or click navigation) is newer than the
      // query, which is only written on load, so it takes priority.
      const currentHash = window.location.hash.slice(1)
      const selectedTab = dashboardTabIds.includes(currentHash)
        ? currentHash
        : new URL(window.location.href).searchParams.get(TAB_PARAM)
      if (
        !dashboardTabIds.includes(selectedTab) ||
        getSelectedTab() === selectedTab
      ) {
        return
      }

      const selectedTabLink = Array.from(
        document.querySelectorAll(TAB_SELECTOR)
      ).find((tabLink) => tabLink.getAttribute('href') === `#${selectedTab}`)
      if (!selectedTabLink) {
        return
      }

      isRestoringResponsiveTab = true
      selectedTabLink.click()
      isRestoringResponsiveTab = false
    })
  })
}

// Tabs reads the hash only during setup. Drop it afterwards so reloads, history entries
// and sign-in redirects do not jump to the tab panel (the search and filter section).
if (initialTab || resultsTab || isDashboardTabFragment) {
  const { pathname, search, searchParams } = new URL(window.location.href)

  // The fragment may have chosen the tab, so keep it in the query to survive reloads.
  const selectedDashboardTab = initialTab || (isDashboardTabFragment && hashId)
  let queryString = search
  const shouldPersistSelectedTab =
    dashboardTabIds.includes(selectedDashboardTab) &&
    searchParams.get(TAB_PARAM) !== selectedDashboardTab &&
    (searchParams.has(TAB_PARAM) || selectedDashboardTab !== ACTIVE_TAB)
  const hasCompletedOnlyFilters =
    selectedDashboardTab === COMPLETED_TAB &&
    (searchParams.has(FILTER_STATUS_PARAM) ||
      searchParams
        .getAll(QUICK_FILTER_PARAM)
        .includes(IN_PROGRESS_QUICK_FILTER))

  if (shouldPersistSelectedTab || hasCompletedOnlyFilters) {
    const updatedSearchParams = withoutCompletedRejectedFilters(
      searchParams,
      selectedDashboardTab
    )
    updatedSearchParams.set(TAB_PARAM, selectedDashboardTab)
    queryString = `?${updatedSearchParams.toString()}`
  }

  window.history.replaceState(
    window.history.state,
    '',
    `${pathname}${queryString}`
  )
}

const updateConsignmentReturnLinks = (tab) => {
  if (!dashboardTabIds.includes(tab)) {
    return
  }

  const dashboardUrl = new URL(window.location.href)
  const searchParams = withoutCompletedRejectedFilters(
    tab === initialQueryTab ? initialSearchParams : dashboardUrl.searchParams,
    tab
  )
  if (searchParams.has(TAB_PARAM) || tab !== ACTIVE_TAB) {
    searchParams.set(TAB_PARAM, tab)
  }

  const queryString = searchParams.toString()
  const returnUrl = queryString
    ? `${dashboardUrl.pathname}?${queryString}`
    : dashboardUrl.pathname
  document
    .querySelectorAll('[data-dashboard-return-link]')
    .forEach((consignmentLink) => {
      const consignmentUrl = new URL(
        consignmentLink.getAttribute('href'),
        dashboardUrl
      )
      consignmentUrl.searchParams.set('returnUrl', returnUrl)
      consignmentLink.setAttribute(
        'href',
        `${consignmentUrl.pathname}${consignmentUrl.search}${consignmentUrl.hash}`
      )
    })
}
updateConsignmentReturnLinks(
  initialTab || (isDashboardTabFragment && hashId) || serverTab
)

// A tab-only fragment from an older link makes the browser scroll to the panel.
if (isDashboardTabFragment) {
  window.addEventListener(
    'pageshow',
    (event) => {
      if (!event.persisted) {
        window.scrollTo(0, 0)
      }
    },
    { once: true }
  )
}

initializeInspectionSearches()

const inspectionErrorSummary = document.querySelector(
  '[data-inspection-error-summary]'
)
inspectionErrorSummary?.focus()

if (resultsTab && !inspectionErrorSummary) {
  window.addEventListener(
    'pageshow',
    () => {
      // Screen readers such as VoiceOver move to the top of the page once load completes,
      // so wait until then before moving focus.
      setTimeout(() => {
        // Batch rows are not focusable for most screen readers, so focus their first link.
        const focusTarget = hashTarget.querySelector?.('a[href]') ?? hashTarget
        hashTarget.scrollIntoView({ block: 'start' })
        focusTarget.focus({ preventScroll: true })
      }, 100)
    },
    { once: true }
  )
}

const updateSummaryCards = (tab) => {
  if (tab !== ACTIVE_TAB && tab !== COMPLETED_TAB) {
    return
  }

  document
    .querySelectorAll('.inspection-dashboard__summary-card')
    .forEach((card) => {
      const variant = card.querySelector(`[data-summary-tab="${tab}"]`)
      const count = card.querySelector('[data-summary-count]')
      const link = card.querySelector('[data-summary-link]')
      if (!variant || !count || !link) {
        return
      }

      count.textContent = variant.dataset.count
      link.setAttribute('href', variant.dataset.href)
    })
}

document.querySelectorAll(TAB_SELECTOR).forEach((tabLink) => {
  tabLink.addEventListener('click', (event) => {
    const targetTab = tabLink.getAttribute('href').split('#').pop()
    if (isRestoringResponsiveTab) {
      updateSummaryCards(targetTab)
      updateConsignmentReturnLinks(targetTab)
      return
    }

    const dashboardHref = tabLink.dataset.dashboardHref
    if (dashboardHref) {
      const currentUrl = new URL(window.location.href)
      const targetUrl = new URL(dashboardHref, currentUrl)
      if (
        targetUrl.pathname !== currentUrl.pathname ||
        targetUrl.search !== currentUrl.search
      ) {
        event.preventDefault()
        window.location.assign(dashboardHref)
        return
      }
    }

    updateSummaryCards(targetTab)
    updateConsignmentReturnLinks(targetTab)
  })
})

const currentSelectedTab = getSelectedTab()
if (currentSelectedTab) {
  updateSummaryCards(currentSelectedTab)
}

window.addEventListener('hashchange', () => {
  const tab = window.location.hash.slice(1)
  updateSummaryCards(tab)
  updateConsignmentReturnLinks(tab)
})
