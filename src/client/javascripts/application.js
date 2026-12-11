import {
  createAll,
  Button,
  Checkboxes,
  ErrorSummary,
  Radios,
  SkipLink,
  Tabs
} from 'govuk-frontend'
import cookies from './cookies.js'

const ARIA_CONTROLS = 'aria-controls'
const ARIA_EXPANDED = 'aria-expanded'
const ARIA_ACTIVE_DESCENDANT = 'aria-activedescendant'
const LISTBOX_OPTION_SELECTOR = '[role="option"]'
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

  setExpanded(
    additionalItems.some((item) => item.querySelector('input:checked'))
  )

  more.addEventListener('click', () => {
    setExpanded(true)
    additionalItems[0].querySelector('input').focus()
  })

  less.addEventListener('click', () => {
    const selected = extra.querySelector('input:checked')
    if (selected) {
      selected.checked = false
      selected.dispatchEvent(new Event('change', { bubbles: true }))
    }
    setExpanded(false)
    more.focus()
  })
})

const declarationUpdaters = []
document
  .querySelectorAll('[data-action-declaration], [data-action-content]')
  .forEach((declaration) => {
    const form = declaration.closest('form')
    const actionRadios = form.querySelectorAll(
      'input[name="inspection-action"]'
    )
    const updateVisibility = () => {
      const actions = (
        declaration.dataset.actionDeclaration ||
        declaration.dataset.actionContent
      ).split(' ')
      const selected = Array.from(actionRadios).find((radio) => radio.checked)
      declaration.hidden = !actions.includes(selected?.value)
    }

    actionRadios.forEach((radio) =>
      radio.addEventListener('change', updateVisibility)
    )
    updateVisibility()
    declarationUpdaters.push(updateVisibility)
  })

// Browsers don't restore form values on refresh because views are sent with
// Cache-Control: no-store, so keep the in-progress action form in this tab's
// sessionStorage. It is removed when the form is submitted.
const actionForm = document
  .querySelector('[data-action-radios]')
  ?.closest('form')
if (actionForm) {
  const draftKey = `inspection-action-draft:${window.location.pathname}`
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
    declarationUpdaters.forEach((updateVisibility) => updateVisibility())
  }

  actionForm.addEventListener('change', saveDraft)
  actionForm.addEventListener('input', saveDraft)
  actionForm.addEventListener('submit', () => {
    try {
      window.sessionStorage.removeItem(draftKey)
    } catch {
      // Nothing was stored if storage is unavailable.
    }
  })
  restoreDraft()
}

// Going back and forward can restore a checked radio without firing change, and
// the restore may happen after this script has run, so re-sync on every show.
if (declarationUpdaters.length > 0) {
  window.addEventListener('pageshow', () => {
    declarationUpdaters.forEach((updateVisibility) => updateVisibility())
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

const closeSearchSuggestions = (search) => {
  search.activeOptionIndex = -1
  search.listbox.hidden = true
  search.input.setAttribute(ARIA_EXPANDED, 'false')
  search.input.removeAttribute(ARIA_ACTIVE_DESCENDANT)
}

const selectSearchOption = (search, value) => {
  search.input.value = value
  search.clearButton.hidden = false
  closeSearchSuggestions(search)
  search.input.form.requestSubmit()
}

const setActiveSearchOption = (search, index) => {
  const options = search.listbox.querySelectorAll(LISTBOX_OPTION_SELECTOR)
  if (!options.length) {
    return
  }

  search.activeOptionIndex = (index + options.length) % options.length
  options.forEach((option, optionIndex) => {
    const selected = optionIndex === search.activeOptionIndex
    option.setAttribute('aria-selected', String(selected))
    if (selected) {
      search.input.setAttribute(ARIA_ACTIVE_DESCENDANT, option.id)
      option.scrollIntoView?.({ block: 'nearest' })
    }
  })
}

const createSuggestionLabel = (value, term) => {
  const label = document.createElement('span')
  const appendText = (text, isMatch = false) => {
    if (!text) {
      return
    }

    const textElement = document.createElement('span')
    if (isMatch) {
      textElement.className = 'inspection-search__suggestion-match'
    }
    textElement.textContent = text
    label.append(textElement)
  }

  let remainingValue = value
  let matchIndex = remainingValue.toLowerCase().indexOf(term)
  while (matchIndex !== -1) {
    appendText(remainingValue.slice(0, matchIndex))
    appendText(remainingValue.slice(matchIndex, matchIndex + term.length), true)
    remainingValue = remainingValue.slice(matchIndex + term.length)
    matchIndex = remainingValue.toLowerCase().indexOf(term)
  }
  appendText(remainingValue)
  return label
}

const createSearchOption = (search, value, term, index) => {
  const option = document.createElement('li')
  option.id = `${search.input.id}-option-${index}`
  option.setAttribute('role', 'option')
  option.setAttribute('aria-selected', 'false')
  option.append(createSuggestionLabel(value, term))
  option.addEventListener('click', () => selectSearchOption(search, value))
  return option
}

const updateSearchSuggestions = (search) => {
  const term = search.input.value.trim().toLowerCase()
  const matches = term
    ? search.options.filter((option) => option.toLowerCase().includes(term))
    : []

  search.listbox.replaceChildren()
  matches.forEach((value, index) =>
    search.listbox.append(createSearchOption(search, value, term, index))
  )

  search.listbox.hidden = matches.length === 0
  search.input.setAttribute(ARIA_EXPANDED, String(matches.length > 0))
  search.input.removeAttribute(ARIA_ACTIVE_DESCENDANT)
  search.activeOptionIndex = -1
  search.clearButton.hidden = !search.input.value

  let statusText
  if (matches.length > 0) {
    const suggestionLabel = matches.length === 1 ? 'suggestion' : 'suggestions'
    statusText = `${matches.length} ${suggestionLabel} available.`
  } else if (term) {
    statusText = 'No suggestions available.'
  } else {
    statusText = ''
  }
  search.status.textContent = statusText
}

const moveSearchSelection = (search, event, getIndex) => {
  event.preventDefault()
  if (search.listbox.hidden) {
    // Reopen suggestions after Escape or a selection, as the combobox pattern expects.
    updateSearchSuggestions(search)
  }

  const optionCount = search.listbox.querySelectorAll(
    LISTBOX_OPTION_SELECTOR
  ).length
  setActiveSearchOption(search, getIndex(optionCount))
}

const handleSearchKeydown = (search, event) => {
  switch (event.key) {
    case 'ArrowDown':
      moveSearchSelection(search, event, () => search.activeOptionIndex + 1)
      break
    case 'ArrowUp':
      moveSearchSelection(search, event, (optionCount) =>
        search.activeOptionIndex < 0
          ? optionCount - 1
          : search.activeOptionIndex - 1
      )
      break
    case 'Enter':
      if (search.activeOptionIndex >= 0) {
        event.preventDefault()
        const selectedOption = search.listbox.querySelectorAll(
          LISTBOX_OPTION_SELECTOR
        )[search.activeOptionIndex]
        selectSearchOption(search, selectedOption.textContent)
      }
      break
    case 'Escape':
      if (!search.listbox.hidden) {
        // Stop browsers clearing a type="search" input when Escape only closes suggestions.
        event.preventDefault()
        closeSearchSuggestions(search)
      }
      break
    case 'Tab':
      // Tab must keep its default behaviour so focus moves on normally.
      closeSearchSuggestions(search)
      break
    default:
      break
  }
}

const initializeInspectionSearch = (searchContainer) => {
  const search = {
    input: searchContainer.querySelector('[role="combobox"]'),
    listbox: searchContainer.querySelector('[role="listbox"]'),
    status: searchContainer.querySelector('[data-search-status]'),
    clearButton: searchContainer.querySelector('.inspection-search__clear'),
    options: Array.from(
      searchContainer.querySelectorAll('[data-search-option]'),
      (option) => option.textContent.trim()
    ).filter(Boolean),
    activeOptionIndex: -1
  }
  const updateSuggestions = () => updateSearchSuggestions(search)

  search.input.addEventListener('input', updateSuggestions)
  search.input.addEventListener('focus', updateSuggestions)
  search.input.addEventListener('click', updateSuggestions)
  search.input.addEventListener('keydown', (event) =>
    handleSearchKeydown(search, event)
  )
  document.addEventListener('click', (event) => {
    if (!searchContainer.contains(event.target)) {
      closeSearchSuggestions(search)
    }
  })
  search.clearButton.addEventListener('click', () => {
    search.input.value = ''
    updateSuggestions()
    search.input.focus()
    search.input.form.requestSubmit()
  })
  search.clearButton.hidden = !search.input.value
}

document
  .querySelectorAll('[data-inspection-search]')
  .forEach(initializeInspectionSearch)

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
