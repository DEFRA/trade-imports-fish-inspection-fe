import { vi } from 'vitest'

vi.mock('govuk-frontend', () => ({
  createAll: vi.fn(),
  Button: 'Button',
  Checkboxes: 'Checkboxes',
  ErrorSummary: 'ErrorSummary',
  Radios: 'Radios',
  SkipLink: 'SkipLink',
  Tabs: 'Tabs'
}))

vi.mock('./cookies.js', () => ({
  default: {
    init: vi.fn()
  }
}))

const createElement = (tagName) => {
  const attributes = new Map()
  const listeners = new Map()
  return {
    tagName,
    attributes,
    dataset: {},
    children: [],
    hidden: false,
    className: '',
    textContent: '',
    append: vi.fn(function (...children) {
      this.children.push(...children)
    }),
    addEventListener: vi.fn((event, listener) =>
      listeners.set(event, listener)
    ),
    getAttribute: vi.fn((name) => attributes.get(name)),
    setAttribute: vi.fn((name, value) => attributes.set(name, value)),
    focus: vi.fn(),
    querySelector: vi.fn(() => null),
    dispatchEvent: vi.fn(),
    listeners
  }
}

const initializeApplication = async (browserElements = {}) => {
  const {
    sortControls = [],
    goodsToggles = [],
    goodsRows = {},
    actionRadios = [],
    actionDeclarations = [],
    actionInputs = [],
    outcomeInputs = [],
    summaryCards = [],
    tabs = [],
    selectedTab = null,
    hash = '#active',
    search = '',
    href = `http://example.test/inspections${search}${hash}`,
    locationAssign = vi.fn(),
    resultsCounts = {}
  } = browserElements
  const windowListeners = new Map()
  const replaceState = vi.fn()

  vi.stubGlobal('window', {
    addEventListener: vi.fn((event, listener) =>
      windowListeners.set(event, listener)
    ),
    location: { hash, search, href, assign: locationAssign },
    history: { replaceState, state: null }
  })
  vi.stubGlobal('document', {
    createElement: vi.fn(createElement),
    getElementById: vi.fn((id) => goodsRows[id] ?? resultsCounts[id]),
    querySelector: vi.fn(() => selectedTab),
    querySelectorAll: vi.fn((selector) => {
      const elements = {
        '[data-goods-toggle]': goodsToggles,
        '[data-inspection-sort-control]': sortControls,
        '.inspection-action-options': actionRadios,
        '[data-action-declaration], [data-action-content]': actionDeclarations,
        'input[name="inspection-action"]': actionInputs,
        'input[name="documentary-check-outcome"]': outcomeInputs,
        '.govuk-tabs__tab': tabs,
        '.inspection-dashboard__summary-card': summaryCards
      }
      return elements[selector] || []
    })
  })

  vi.resetModules()
  await import('./application.js')

  const govukFrontend = await import('govuk-frontend')
  const cookies = await import('./cookies.js')

  return {
    cookies,
    govukFrontend,
    windowListeners,
    locationAssign,
    replaceState
  }
}

afterEach(() => {
  vi.unstubAllGlobals()
  vi.resetModules()
  vi.clearAllMocks()
})

describe('application browser initialization', () => {
  test('does not automatically submit a changed sort control', async () => {
    const control = {
      addEventListener: vi.fn()
    }

    const { cookies, govukFrontend } = await initializeApplication({
      sortControls: [control]
    })

    expect(cookies.default.init).toHaveBeenCalledOnce()
    expect(control.addEventListener).not.toHaveBeenCalled()
    expect(
      govukFrontend.createAll.mock.calls.map(([component]) => component)
    ).toEqual([
      'Button',
      'Checkboxes',
      'ErrorSummary',
      'Radios',
      'SkipLink',
      'Tabs'
    ])
  })

  test.each(['active', 'completed'])(
    'focuses the %s results count after Apply',
    async (tab) => {
      const count = {
        dataset: { resultsTab: tab },
        focus: vi.fn(),
        scrollIntoView: vi.fn()
      }
      const id = `${tab}-results`
      const { windowListeners } = await initializeApplication({
        hash: `#${id}`,
        resultsCounts: { [id]: count }
      })

      expect(window.history.replaceState).toHaveBeenCalledWith(
        null,
        '',
        `#${tab}`
      )
      vi.useFakeTimers()
      windowListeners.get('pageshow')()
      expect(count.focus).not.toHaveBeenCalled()
      vi.runAllTimers()
      vi.useRealTimers()
      expect(count.focus).toHaveBeenCalledOnce()
      expect(count.scrollIntoView).toHaveBeenCalledWith({ block: 'start' })
    }
  )

  test.each(['active', 'completed'])(
    'normalizes %s pagination fragments to their tab and focuses the batch',
    async (tab) => {
      const link = { focus: vi.fn() }
      const row = {
        dataset: { resultsTab: tab },
        focus: vi.fn(),
        querySelector: vi.fn(() => link),
        scrollIntoView: vi.fn()
      }
      const { windowListeners } = await initializeApplication({
        hash: `#${tab}-next-batch`,
        resultsCounts: { [`${tab}-next-batch`]: row }
      })

      expect(window.history.replaceState).toHaveBeenCalledWith(
        null,
        '',
        `#${tab}`
      )
      vi.useFakeTimers()
      windowListeners.get('pageshow')()
      vi.runAllTimers()
      vi.useRealTimers()
      expect(row.scrollIntoView).toHaveBeenCalledWith({ block: 'start' })
      expect(link.focus).toHaveBeenCalledWith({ preventScroll: true })
      expect(row.focus).not.toHaveBeenCalled()
    }
  )

  test('uses the server-selected tab when the URL has no fragment', async () => {
    const selectedTab = {
      getAttribute: vi.fn(() => '#completed')
    }
    await initializeApplication({ hash: '', selectedTab })

    expect(window.history.replaceState).toHaveBeenCalledWith(
      null,
      '',
      '#completed'
    )
  })

  test('does not move focus on an ordinary tab visit', async () => {
    const { windowListeners } = await initializeApplication()
    expect(windowListeners.has('pageshow')).toBe(false)
    expect(window.history.replaceState).not.toHaveBeenCalled()
  })

  test('shows each action declaration only when its action is selected', async () => {
    const decisionRadio = {
      value: 'issue-decision',
      checked: false,
      listeners: [],
      addEventListener: vi.fn((event, listener) => {
        decisionRadio.listeners.push(listener)
      })
    }
    const otherRadio = {
      value: 'add-note',
      checked: false,
      listeners: [],
      addEventListener: vi.fn((event, listener) => {
        otherRadio.listeners.push(listener)
      })
    }
    const form = {
      querySelectorAll: vi.fn(() => [decisionRadio, otherRadio])
    }
    const confirmation = {
      hidden: true,
      dataset: { actionDeclaration: 'issue-decision' },
      closest: vi.fn(() => form)
    }
    const content = {
      hidden: false,
      dataset: { actionContent: 'add-note issue-decision' },
      closest: vi.fn(() => form)
    }

    await initializeApplication({ actionDeclarations: [confirmation, content] })

    expect(confirmation.hidden).toBe(true)
    expect(content.hidden).toBe(true)
    decisionRadio.checked = true
    decisionRadio.listeners.forEach((listener) => listener())
    expect(confirmation.hidden).toBe(false)
    expect(content.hidden).toBe(false)

    decisionRadio.checked = false
    otherRadio.checked = true
    otherRadio.listeners.forEach((listener) => listener())
    expect(confirmation.hidden).toBe(true)
    expect(content.hidden).toBe(false)
  })

  test('progressively enhances goods disclosure and keeps its state accessible', async () => {
    const attributes = new Map([
      ['aria-controls', 'goods-extra-1'],
      ['aria-expanded', 'false']
    ])
    const button = {
      addEventListener: vi.fn((event, listener) => {
        button.clickListener = listener
      }),
      getAttribute: vi.fn((name) => attributes.get(name) || null),
      hidden: true,
      setAttribute: vi.fn((name, value) => attributes.set(name, value)),
      textContent: 'Show more'
    }
    const goodsRows = { hidden: false }

    await initializeApplication({
      goodsToggles: [button],
      goodsRows: { 'goods-extra-1': goodsRows }
    })

    expect(goodsRows.hidden).toBe(true)
    expect(button.hidden).toBe(false)

    button.clickListener()
    expect(goodsRows.hidden).toBe(false)
    expect(button.getAttribute('aria-expanded')).toBe('true')
    expect(button.textContent).toBe('Show less')

    button.clickListener()
    expect(goodsRows.hidden).toBe(true)
    expect(button.getAttribute('aria-expanded')).toBe('false')
    expect(button.textContent).toBe('Show more')
  })

  test('shows three action radios with a divider and expands the rest', async () => {
    const options = Array.from({ length: 9 }, () => {
      const input = { focus: vi.fn() }
      return {
        classList: {
          contains: (className) => className === 'govuk-radios__item'
        },
        querySelector: vi.fn((selector) =>
          selector === 'input' ? input : null
        )
      }
    })
    const actionGroup = {
      id: 'inspection-action-options'
    }
    const radios = {
      children: options,
      closest: vi.fn(() => actionGroup),
      append: vi.fn((...elements) => radios.children.push(...elements))
    }

    await initializeApplication({ actionRadios: [radios] })

    const more = radios.children.at(-2)
    const extra = radios.children.at(-1)
    const less = extra.children.at(-1)

    expect(extra.hidden).toBe(true)
    expect(extra.children[0].tagName).toBe('hr')
    expect(extra.children[0].className).toContain(
      'govuk-section-break--visible'
    )
    expect(extra.children).toContain(options[3])
    expect(more.textContent).toBe('Show more options')
    expect(more.className).toContain('inspection-action-options__toggle')

    more.listeners.get('click')()
    expect(extra.hidden).toBe(false)
    expect(more.hidden).toBe(true)

    less.listeners.get('click')()
    expect(extra.hidden).toBe(true)
    expect(more.hidden).toBe(false)
  })

  test('updates mismatch summary count and destination when the selected tab changes', async () => {
    const makeVariant = (tab, count, href) => ({
      dataset: {
        count: String(count),
        href
      },
      tab
    })
    const variants = {
      active: makeVariant('active', 3, '/inspections?tab=active#active'),
      completed: makeVariant(
        'completed',
        7,
        '/inspections?tab=completed#completed'
      )
    }
    const count = { textContent: '3' }
    const link = { setAttribute: vi.fn() }
    const card = {
      querySelector: vi.fn((selector) => {
        if (selector === '[data-summary-count]') {
          return count
        }
        if (selector === '[data-summary-link]') {
          return link
        }
        const [, tab] = selector.match(/data-summary-tab="([^"]+)"/) || []
        return variants[tab]
      })
    }
    const activeTab = {
      dataset: {},
      addEventListener: vi.fn(),
      getAttribute: vi.fn(() => '#active')
    }
    const completedTab = {
      dataset: {},
      addEventListener: vi.fn((event, listener) => {
        completedTab.clickListener = listener
      }),
      getAttribute: vi.fn(() => '#completed')
    }
    const { windowListeners } = await initializeApplication({
      summaryCards: [card],
      tabs: [activeTab, completedTab],
      selectedTab: activeTab
    })

    expect(count.textContent).toBe('3')
    completedTab.clickListener()
    expect(count.textContent).toBe('7')
    expect(link.setAttribute).toHaveBeenLastCalledWith(
      'href',
      '/inspections?tab=completed#completed'
    )

    window.location.hash = '#active'
    windowListeners.get('hashchange')()
    expect(count.textContent).toBe('3')
    expect(link.setAttribute).toHaveBeenLastCalledWith(
      'href',
      '/inspections?tab=active#active'
    )
  })

  test('reloads to the completed tab without status when a status filter is active', async () => {
    const activeTab = createElement('a')
    activeTab.setAttribute('href', '#active')
    const completedTab = createElement('a')
    completedTab.setAttribute('href', '#completed')
    completedTab.dataset.dashboardHref =
      '/inspections?tab=completed&filter-origin=France#completed'
    const { locationAssign } = await initializeApplication({
      tabs: [activeTab, completedTab],
      selectedTab: activeTab,
      search: '?tab=active&filter-status=IN_PROGRESS&filter-origin=France'
    })
    const event = { preventDefault: vi.fn() }

    completedTab.listeners.get('click')(event)

    expect(event.preventDefault).toHaveBeenCalledOnce()
    expect(locationAssign).toHaveBeenCalledWith(
      '/inspections?tab=completed&filter-origin=France#completed'
    )
  })

  test('navigates to the completed tab while retaining non-status filters', async () => {
    const activeTab = createElement('a')
    activeTab.setAttribute('href', '#active')
    const completedTab = createElement('a')
    completedTab.setAttribute('href', '#completed')
    completedTab.dataset.dashboardHref =
      '/inspections?tab=completed&filter-origin=Canada#completed'
    const { locationAssign } = await initializeApplication({
      tabs: [activeTab, completedTab],
      selectedTab: activeTab,
      search: '?tab=active&filter-origin=Canada'
    })
    const event = { preventDefault: vi.fn() }

    completedTab.listeners.get('click')(event)

    expect(event.preventDefault).toHaveBeenCalledOnce()
    expect(locationAssign).toHaveBeenCalledWith(
      '/inspections?tab=completed&filter-origin=Canada#completed'
    )
  })

  test('initializes the mismatch card from the tab selected after Tabs setup', async () => {
    const variants = {
      active: {
        dataset: { count: '3', href: '/inspections?tab=active#active' }
      },
      completed: {
        dataset: { count: '7', href: '/inspections?tab=completed#completed' }
      }
    }
    const count = { textContent: '' }
    const link = { setAttribute: vi.fn() }
    const card = {
      querySelector: vi.fn((selector) => {
        if (selector === '[data-summary-count]') {
          return count
        }
        if (selector === '[data-summary-link]') {
          return link
        }
        const [, tab] = selector.match(/data-summary-tab="([^"]+)"/) || []
        return variants[tab]
      })
    }
    // Server renders Active as selected; Tabs then applies #completed from the hash.
    const selectedTab = {
      getAttribute: vi
        .fn()
        .mockReturnValueOnce('#active')
        .mockReturnValue('#completed')
    }

    await initializeApplication({
      hash: '#completed',
      summaryCards: [card],
      selectedTab
    })

    expect(count.textContent).toBe('7')
    expect(link.setAttribute).toHaveBeenLastCalledWith(
      'href',
      '/inspections?tab=completed#completed'
    )
  })

  test('initializes the tab from a selected link with a full URL', async () => {
    const selectedTab = createElement('a')
    selectedTab.setAttribute(
      'href',
      '/inspections?tab=completed&filter-origin=Canada#completed'
    )
    const { replaceState } = await initializeApplication({
      hash: '',
      selectedTab
    })

    expect(replaceState).toHaveBeenCalledWith(null, '', '#completed')
  })

  test('leaves a goods toggle alone when its rows container is missing', async () => {
    const button = {
      addEventListener: vi.fn(),
      getAttribute: vi.fn(() => 'missing-rows'),
      hidden: true
    }

    await initializeApplication({ goodsToggles: [button] })

    expect(button.addEventListener).not.toHaveBeenCalled()
    expect(button.hidden).toBe(true)
  })

  test('does not enhance action options when there are no extra options', async () => {
    const options = Array.from({ length: 3 }, () => ({
      classList: { contains: () => true }
    }))
    const radios = {
      children: options,
      closest: vi.fn(),
      append: vi.fn()
    }

    await initializeApplication({ actionRadios: [radios] })

    expect(radios.closest).not.toHaveBeenCalled()
    expect(radios.append).not.toHaveBeenCalled()
  })

  test('unchecks a hidden additional action when Show less is clicked', async () => {
    const options = Array.from({ length: 4 }, () => ({
      classList: {
        contains: (className) => className === 'govuk-radios__item'
      },
      querySelector: vi.fn(() => ({ focus: vi.fn() }))
    }))
    const radios = {
      children: options,
      closest: vi.fn(() => ({ id: 'inspection-action-options' })),
      append: vi.fn((...elements) => radios.children.push(...elements))
    }

    await initializeApplication({ actionRadios: [radios] })

    const extra = radios.children.at(-1)
    const less = extra.children.at(-1)
    const selectedInput = {
      checked: true,
      dispatchEvent: vi.fn()
    }
    extra.querySelector = vi.fn(() => selectedInput)

    less.listeners.get('click')()

    expect(selectedInput.checked).toBe(false)
    expect(selectedInput.dispatchEvent.mock.calls[0][0].type).toBe('change')
    expect(extra.hidden).toBe(true)
  })

  test('clears the documentary check outcome when a different action is selected', async () => {
    const actionRadio = {
      value: 'add-note',
      addEventListener: vi.fn()
    }
    const decisionRadio = {
      value: 'issue-decision',
      addEventListener: vi.fn()
    }
    const outcome = { checked: true }

    await initializeApplication({
      actionInputs: [actionRadio, decisionRadio],
      outcomeInputs: [outcome]
    })

    actionRadio.addEventListener.mock.calls[0][1]()
    expect(outcome.checked).toBe(false)

    outcome.checked = true
    decisionRadio.addEventListener.mock.calls[0][1]()
    expect(outcome.checked).toBe(true)
  })

  test('ignores hash changes that do not name a dashboard tab', async () => {
    const count = { textContent: '3' }
    const card = {
      querySelector: vi.fn(() => count)
    }
    const { windowListeners } = await initializeApplication({
      summaryCards: [card]
    })

    window.location.hash = '#results'
    windowListeners.get('hashchange')()

    expect(card.querySelector).not.toHaveBeenCalled()
    expect(count.textContent).toBe('3')
  })

  test('skips summary cards that are missing a variant, count or link', async () => {
    const card = {
      querySelector: vi.fn(() => null)
    }
    const selectedTab = {
      getAttribute: vi.fn(() => '#active')
    }

    await initializeApplication({ summaryCards: [card], selectedTab })

    expect(card.querySelector).toHaveBeenCalled()
  })

  test('keeps the current page when a tab links to the URL already shown', async () => {
    const completedTab = createElement('a')
    completedTab.setAttribute('href', '#completed')
    completedTab.dataset.dashboardHref = '/inspections?tab=completed#completed'
    const { locationAssign } = await initializeApplication({
      tabs: [completedTab],
      search: '?tab=completed'
    })
    const event = { preventDefault: vi.fn() }

    completedTab.listeners.get('click')(event)

    expect(event.preventDefault).not.toHaveBeenCalled()
    expect(locationAssign).not.toHaveBeenCalled()
  })
})
