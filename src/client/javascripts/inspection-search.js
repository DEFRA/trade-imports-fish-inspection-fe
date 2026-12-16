const ARIA_EXPANDED = 'aria-expanded'
const ARIA_ACTIVE_DESCENDANT = 'aria-activedescendant'
const LISTBOX_OPTION_SELECTOR = '[role="option"]'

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

export const initializeInspectionSearches = () => {
  document
    .querySelectorAll('[data-inspection-search]')
    .forEach(initializeInspectionSearch)
}
