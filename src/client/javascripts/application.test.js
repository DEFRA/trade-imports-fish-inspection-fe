import { vi } from 'vitest'

vi.mock('govuk-frontend', () => ({
  createAll: vi.fn((component) => {
    if (component === 'Tabs') {
      window.tabsInitializationHash = window.location.hash
      window.tabsInitialized = true
    }
  }),
  Button: 'Button',
  CharacterCount: 'CharacterCount',
  Checkboxes: 'Checkboxes',
  ErrorSummary: class ErrorSummary {
    constructor($root) {
      this.$root = $root
    }
  },
  NotificationBanner: 'NotificationBanner',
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
  const element = {
    tagName,
    attributes,
    dataset: {},
    children: [],
    hidden: false,
    textContent: '',
    append: vi.fn(function (...children) {
      this.children.push(...children)
    }),
    replaceChildren: vi.fn(function (...children) {
      this.children = [...children]
    }),
    addEventListener: vi.fn((event, listener) =>
      listeners.set(event, listener)
    ),
    getAttribute: vi.fn((name) => attributes.get(name)),
    setAttribute: vi.fn((name, value) => attributes.set(name, value)),
    focus: vi.fn(),
    scrollIntoView: vi.fn(),
    querySelector: vi.fn(() => null),
    dispatchEvent: vi.fn(),
    listeners
  }
  Object.defineProperty(element, 'textContent', {
    get: () =>
      element._textContent ??
      element.children.map((child) => child.textContent).join(''),
    set: (value) => {
      element._textContent = value
    }
  })
  return element
}

const createDashboardTabs = () =>
  ['active', 'completed'].map((tab) => {
    const tabLink = createElement('a')
    tabLink.setAttribute('href', `#${tab}`)
    tabLink.dataset.dashboardHref = `/inspections?tab=${tab}#${tab}`
    return tabLink
  })

const createSessionStorage = (initial = {}) => {
  const items = new Map(Object.entries(initial))
  return {
    items,
    get length() {
      return items.size
    },
    key: vi.fn((index) => Array.from(items.keys())[index] ?? null),
    getItem: vi.fn((key) => items.get(key) ?? null),
    setItem: vi.fn((key, value) => items.set(key, value)),
    removeItem: vi.fn((key) => items.delete(key))
  }
}

const SIGN_OUT_SELECTOR = 'form[data-sign-out-form]'
const CONDITIONAL_VISIBLE_CLASS = 'inspection-action-conditional--visible'

// Declarations are shown by a class rather than the hidden attribute.
const createDeclaration = (properties) => {
  const classes = new Set()
  return {
    ...properties,
    classList: {
      toggle: vi.fn((name, force) => {
        const enable = force ?? !classes.has(name)
        if (enable) {
          classes.add(name)
        } else {
          classes.delete(name)
        }
        return enable
      }),
      contains: (name) => classes.has(name)
    }
  }
}

const isDeclarationShown = (declaration) =>
  declaration.classList.contains(CONDITIONAL_VISIBLE_CLASS)

const initializeApplication = async (browserElements = {}) => {
  const {
    sortControls = [],
    goodsToggles = [],
    goodsRows = {},
    actionRadios = [],
    actionDeclarations = [],
    actionInputs = [],
    outcomeInputs = [],
    declarationInputs = [],
    summaryCards = [],
    consignmentLinks = [],
    tabs = [],
    selectedTab = null,
    hash = '#active',
    search = '',
    href = `http://example.test/inspections${search}${hash}`,
    pathname = '/inspections',
    locationAssign = vi.fn(),
    resultsCounts = {},
    searchContainers = [],
    errorSummary = null,
    actionForm = null,
    actionErrors = null,
    actionSuccess = null,
    mainElement = null,
    broadcastChannel = undefined,
    sessionStorage = createSessionStorage()
  } = browserElements
  const windowListeners = new Map()
  const documentListeners = new Map()
  const mediaQueryListeners = new Map()
  const location = { hash, search, href, pathname, assign: locationAssign }
  const tabsMediaQuery = {
    addEventListener: vi.fn((event, listener) =>
      mediaQueryListeners.set(event, listener)
    )
  }
  const replaceState = vi.fn((_state, _title, url) => {
    const updatedUrl = new URL(url, location.href)
    location.hash = updatedUrl.hash
    location.href = updatedUrl.href
  })

  vi.stubGlobal('window', {
    addEventListener: vi.fn((event, listener) =>
      windowListeners.set(event, listener)
    ),
    getComputedStyle: vi.fn(() => ({
      getPropertyValue: vi.fn(() => '40.0625em')
    })),
    location,
    matchMedia: vi.fn(() => tabsMediaQuery),
    requestAnimationFrame: vi.fn((callback) => callback()),
    scrollTo: vi.fn(),
    history: { replaceState, state: null },
    BroadcastChannel: broadcastChannel,
    sessionStorage
  })
  vi.stubGlobal('document', {
    documentElement: {},
    addEventListener: vi.fn((event, listener) =>
      documentListeners.set(event, listener)
    ),
    createElement: vi.fn(createElement),
    getElementById: vi.fn((id) => goodsRows[id] ?? resultsCounts[id]),
    querySelector: vi.fn((selector) => {
      if (selector === '[data-inspection-error-summary]') {
        return errorSummary
      }
      if (selector === '[data-action-radios]') {
        return { closest: vi.fn(() => actionForm) }
      }
      if (selector === '[data-action-errors]') {
        return actionErrors
      }
      if (selector === '[data-action-success]') {
        return actionSuccess
      }
      if (selector === 'main') {
        return mainElement
      }
      return selectedTab
    }),
    querySelectorAll: vi.fn((selector) => {
      const elements = {
        '[data-goods-toggle]': goodsToggles,
        '[data-inspection-search]': searchContainers,
        '[data-inspection-sort-control]': sortControls,
        '.inspection-action-options': actionRadios,
        '[data-action-declaration], [data-action-content]': actionDeclarations,
        'input[name="inspection-action"]': actionInputs,
        'input[name="documentary-check-outcome"]': outcomeInputs,
        'input[name="documentary-check-outcome"], [data-action-declaration] input[type="checkbox"]':
          [...outcomeInputs, ...declarationInputs],
        '[data-dashboard-return-link]': consignmentLinks,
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
    documentListeners,
    mediaQueryListeners,
    windowListeners,
    locationAssign,
    replaceState,
    tabsMediaQuery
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
      govukFrontend.createAll.mock.calls.map(([component]) =>
        typeof component === 'string' ? component : component.name
      )
    ).toEqual([
      'Button',
      'CharacterCount',
      'Checkboxes',
      'ErrorSummary',
      'NotificationBanner',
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
    'removes the hash after initialising %s tabs and lands at the top',
    async (tab) => {
      const panel = { dataset: {} }
      const { windowListeners } = await initializeApplication({
        hash: `#${tab}`,
        search: '?tab=completed',
        href: `http://example.test/inspections?tab=completed#${tab}`,
        resultsCounts: { [tab]: panel },
        tabs: createDashboardTabs()
      })

      expect(window.tabsInitializationHash).toBe(`#${tab}`)
      expect(window.history.replaceState).toHaveBeenLastCalledWith(
        null,
        '',
        `/inspections?tab=${tab}`
      )
      windowListeners.get('pageshow')({ persisted: false })
      expect(window.scrollTo).toHaveBeenCalledWith(0, 0)
    }
  )

  test('keeps the browser scroll position when restored from the back-forward cache', async () => {
    const { windowListeners } = await initializeApplication({
      hash: '#active',
      resultsCounts: { active: { dataset: {} } },
      tabs: createDashboardTabs()
    })

    windowListeners.get('pageshow')({ persisted: true })
    expect(window.scrollTo).not.toHaveBeenCalled()
  })

  test('does not set a hash when loading the dashboard without one', async () => {
    const { windowListeners } = await initializeApplication({
      hash: '',
      href: 'http://example.test/inspections?tab=active',
      selectedTab: { getAttribute: vi.fn(() => '#active') },
      tabs: createDashboardTabs()
    })

    expect(window.history.replaceState).toHaveBeenLastCalledWith(
      null,
      '',
      '/inspections?tab=active'
    )
    expect(windowListeners.has('pageshow')).toBe(false)
  })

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

  test('keeps the server-selected tab when validation suppresses its results heading', async () => {
    const selectedTab = {
      getAttribute: vi.fn(() => '#completed')
    }

    await initializeApplication({
      hash: '#completed-results',
      selectedTab,
      errorSummary: { focus: vi.fn() }
    })

    expect(window.history.replaceState).toHaveBeenCalledWith(
      null,
      '',
      '#completed'
    )
    expect(window.tabsInitializationHash).toBe('#completed')
  })

  test('keeps the fragment-selected tab in the query when the fragment is removed', async () => {
    const { replaceState } = await initializeApplication({
      hash: '#completed',
      href: 'http://example.test/inspections?tab=active&search=North%20Star#completed',
      selectedTab: { getAttribute: vi.fn(() => '#completed') },
      tabs: createDashboardTabs()
    })

    expect(replaceState).toHaveBeenLastCalledWith(
      null,
      '',
      '/inspections?tab=completed&search=North+Star'
    )
  })

  test('restores the query-selected tab after responsive tab reinitialization', async () => {
    let selectedTabId = 'completed'
    const activeTab = createElement('a')
    activeTab.setAttribute('href', '#active')
    activeTab.dataset.dashboardHref = '/inspections?tab=active#active'
    const completedTab = createElement('a')
    completedTab.setAttribute('href', '#completed')
    completedTab.dataset.dashboardHref = '/inspections?tab=completed#completed'
    completedTab.click = vi.fn(() => {
      selectedTabId = 'completed'
      completedTab.listeners.get('click')({ preventDefault: vi.fn() })
    })
    const selectedTab = {
      getAttribute: vi.fn(() => `#${selectedTabId}`)
    }

    const { mediaQueryListeners } = await initializeApplication({
      hash: '',
      href: 'http://example.test/inspections?tab=completed&filter-origin=France',
      selectedTab,
      tabs: [activeTab, completedTab]
    })

    selectedTabId = 'active'
    mediaQueryListeners.get('change')({ matches: true })

    expect(completedTab.click).toHaveBeenCalledOnce()
    expect(selectedTabId).toBe('completed')
  })

  test.each([
    ['completed', 'active'],
    ['active', 'completed']
  ])(
    'prefers the %s tab fragment over a stale %s query after resizing',
    async (fragmentTab, staleQueryTab) => {
      let selectedTabId = staleQueryTab
      const tabs = ['active', 'completed'].map((tab) => {
        const tabLink = createElement('a')
        tabLink.setAttribute('href', `#${tab}`)
        tabLink.dataset.dashboardHref = `/inspections?tab=${tab}#${tab}`
        tabLink.click = vi.fn(() => {
          selectedTabId = tab
          tabLink.listeners.get('click')({ preventDefault: vi.fn() })
        })
        return tabLink
      })
      const { mediaQueryListeners } = await initializeApplication({
        hash: '',
        href: `http://example.test/inspections?tab=${staleQueryTab}`,
        selectedTab: { getAttribute: vi.fn(() => `#${selectedTabId}`) },
        tabs
      })

      // Keyboard navigation changes the fragment without touching the query.
      window.location.hash = `#${fragmentTab}`
      window.location.href = `http://example.test/inspections?tab=${staleQueryTab}#${fragmentTab}`
      selectedTabId = staleQueryTab
      mediaQueryListeners.get('change')({ matches: true })

      const [activeTab, completedTab] = tabs
      const fragmentLink = fragmentTab === 'active' ? activeTab : completedTab
      const staleLink = fragmentTab === 'active' ? completedTab : activeTab
      expect(fragmentLink.click).toHaveBeenCalledOnce()
      expect(staleLink.click).not.toHaveBeenCalled()
      expect(selectedTabId).toBe(fragmentTab)
    }
  )

  test('does not click a tab again when the fragment tab is already selected after resizing', async () => {
    const tabs = createDashboardTabs()
    tabs.forEach((tabLink) => {
      tabLink.click = vi.fn()
    })
    const { mediaQueryListeners } = await initializeApplication({
      hash: '',
      href: 'http://example.test/inspections?tab=active',
      selectedTab: { getAttribute: vi.fn(() => '#completed') },
      tabs
    })

    window.location.hash = '#completed'
    window.location.href =
      'http://example.test/inspections?tab=active#completed'
    mediaQueryListeners.get('change')({ matches: true })

    tabs.forEach((tabLink) => expect(tabLink.click).not.toHaveBeenCalled())
  })

  test('updates consignment return links to the client-selected tab', async () => {
    const consignmentLink = createElement('a')
    consignmentLink.setAttribute(
      'href',
      '/inspection/GB-IUU-2026-11002?returnUrl=%2Finspections%3Ftab%3Dactive'
    )

    await initializeApplication({
      hash: '#completed',
      href: 'http://example.test/inspections?tab=active&filter-origin=France#completed',
      resultsCounts: { completed: { dataset: {} } },
      consignmentLinks: [consignmentLink],
      tabs: createDashboardTabs()
    })

    const consignmentUrl = new URL(
      consignmentLink.getAttribute('href'),
      'http://example.test'
    )
    expect(consignmentUrl.pathname).toBe('/inspection/GB-IUU-2026-11002')
    expect(consignmentUrl.searchParams.get('returnUrl')).toBe(
      '/inspections?tab=completed&filter-origin=France'
    )
  })

  test('keeps the active status filter in return links after the address bar is rewritten for the completed tab', async () => {
    const consignmentLink = createElement('a')
    consignmentLink.setAttribute(
      'href',
      '/inspection/GB-IUU-2026-11002?returnUrl=%2Finspections'
    )
    const { windowListeners } = await initializeApplication({
      hash: '#completed',
      href: 'http://example.test/inspections?tab=active&filter-status=IN_PROGRESS&page=2#completed',
      search: '?tab=active&filter-status=IN_PROGRESS&page=2',
      resultsCounts: { completed: { dataset: {} } },
      consignmentLinks: [consignmentLink],
      tabs: createDashboardTabs()
    })
    const getReturnUrl = () =>
      new URL(
        consignmentLink.getAttribute('href'),
        'http://example.test'
      ).searchParams.get('returnUrl')

    expect(getReturnUrl()).toBe('/inspections?tab=completed&page=2')

    window.location.hash = '#active'
    windowListeners.get('hashchange')()

    expect(getReturnUrl()).toBe(
      '/inspections?tab=active&filter-status=IN_PROGRESS&page=2'
    )
  })

  test('updates notification return links after an in-page tab switch', async () => {
    const consignmentLink = createElement('a')
    consignmentLink.setAttribute(
      'href',
      '/inspection/GB-IUU-2026-11002?returnUrl=%2Finspections%3Ftab%3Dactive'
    )
    const { windowListeners } = await initializeApplication({
      hash: '#active',
      href: 'http://example.test/inspections?tab=active&filter-origin=France#active',
      consignmentLinks: [consignmentLink],
      tabs: createDashboardTabs()
    })

    window.location.hash = '#completed'
    window.location.href =
      'http://example.test/inspections?tab=active&filter-origin=France#completed'
    windowListeners.get('hashchange')()

    const consignmentUrl = new URL(
      consignmentLink.getAttribute('href'),
      'http://example.test'
    )
    expect(consignmentUrl.searchParams.get('returnUrl')).toBe(
      '/inspections?tab=completed&filter-origin=France'
    )
  })

  test('clears active-only filters when persisting the completed tab', async () => {
    const { replaceState } = await initializeApplication({
      hash: '#completed',
      href: 'http://example.test/inspections?tab=active&filter-status=IN_PROGRESS&quick-filter=in-progress&quick-filter=completed-today&filter-origin=France#completed',
      selectedTab: { getAttribute: vi.fn(() => '#completed') },
      tabs: createDashboardTabs()
    })

    expect(replaceState).toHaveBeenLastCalledWith(
      null,
      '',
      '/inspections?tab=completed&quick-filter=completed-today&filter-origin=France'
    )
  })

  test('keeps consignment section fragments and scroll position', async () => {
    const evidenceHeading = { dataset: {} }
    const { windowListeners, replaceState } = await initializeApplication({
      hash: '#evidence-heading',
      href: 'http://example.test/inspection/GB-IUU-2026-11002#evidence-heading',
      resultsCounts: { 'evidence-heading': evidenceHeading }
    })

    expect(replaceState).not.toHaveBeenCalled()
    expect(window.location.hash).toBe('#evidence-heading')
    expect(windowListeners.has('pageshow')).toBe(false)
  })

  test('does not move focus on an ordinary tab visit', async () => {
    const { windowListeners } = await initializeApplication()
    expect(windowListeners.has('pageshow')).toBe(false)
    expect(window.history.replaceState).not.toHaveBeenCalledWith(
      null,
      '',
      expect.stringContaining('#')
    )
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
      classList: { add: vi.fn() },
      querySelectorAll: vi.fn(() => [decisionRadio, otherRadio])
    }
    const confirmation = createDeclaration({
      dataset: { actionDeclaration: 'issue-decision' },
      closest: vi.fn(() => form)
    })
    const content = createDeclaration({
      dataset: { actionContent: 'add-note issue-decision' },
      closest: vi.fn(() => form)
    })

    await initializeApplication({ actionDeclarations: [confirmation, content] })

    expect(form.classList.add).toHaveBeenCalledTimes(1)
    expect(form.classList.add).toHaveBeenCalledWith(
      'inspection-action-form--enhanced'
    )
    expect(isDeclarationShown(confirmation)).toBe(false)
    expect(isDeclarationShown(content)).toBe(false)
    decisionRadio.checked = true
    decisionRadio.listeners.forEach((listener) => listener())
    expect(isDeclarationShown(confirmation)).toBe(true)
    expect(isDeclarationShown(content)).toBe(true)

    decisionRadio.checked = false
    otherRadio.checked = true
    otherRadio.listeners.forEach((listener) => listener())
    expect(isDeclarationShown(confirmation)).toBe(false)
    expect(isDeclarationShown(content)).toBe(true)
  })

  test('does not mark the form as enhanced when a declaration fails to initialize', async () => {
    const form = {
      classList: { add: vi.fn() },
      querySelectorAll: vi.fn(() => {
        throw new Error('initialization failed')
      })
    }
    const confirmation = createDeclaration({
      dataset: { actionDeclaration: 'issue-decision' },
      closest: vi.fn(() => form)
    })

    await expect(
      initializeApplication({ actionDeclarations: [confirmation] })
    ).rejects.toThrow('initialization failed')

    expect(form.classList.add).not.toHaveBeenCalled()
  })

  test('shows the decision declaration only once an outcome is selected', async () => {
    const decisionRadio = {
      value: 'issue-decision',
      checked: true,
      addEventListener: vi.fn()
    }
    const outcomeRadio = {
      value: 'satisfactory',
      checked: false,
      listeners: [],
      addEventListener: vi.fn((event, listener) => {
        outcomeRadio.listeners.push(listener)
      })
    }
    const form = {
      classList: { add: vi.fn() },
      querySelectorAll: vi.fn((selector) =>
        selector === 'input[name="inspection-action"]'
          ? [decisionRadio]
          : [outcomeRadio]
      )
    }
    const confirmation = createDeclaration({
      dataset: { actionDeclaration: 'issue-decision', requiresOutcome: '' },
      closest: vi.fn(() => form)
    })

    await initializeApplication({ actionDeclarations: [confirmation] })
    expect(isDeclarationShown(confirmation)).toBe(false)

    outcomeRadio.checked = true
    outcomeRadio.listeners.forEach((listener) => listener())
    expect(isDeclarationShown(confirmation)).toBe(true)

    outcomeRadio.checked = false
    outcomeRadio.listeners.forEach((listener) => listener())
    expect(isDeclarationShown(confirmation)).toBe(false)
  })

  test('re-syncs action declarations when a restored page is shown again', async () => {
    const decisionRadio = {
      value: 'issue-decision',
      checked: false,
      addEventListener: vi.fn()
    }
    const form = {
      classList: { add: vi.fn() },
      querySelectorAll: vi.fn(() => [decisionRadio])
    }
    const confirmation = createDeclaration({
      dataset: { actionDeclaration: 'issue-decision' },
      closest: vi.fn(() => form)
    })

    const { windowListeners } = await initializeApplication({
      actionDeclarations: [confirmation]
    })
    expect(isDeclarationShown(confirmation)).toBe(false)

    // Back/forward restores the checked state without firing a change event.
    decisionRadio.checked = true
    windowListeners.get('pageshow')({ persisted: true })

    expect(isDeclarationShown(confirmation)).toBe(true)
  })

  test('expands the action options when a restored draft selects one of them', async () => {
    const draftKey = 'inspection-action-draft:/inspection/GB-1'
    const extraInput = {
      tagName: 'INPUT',
      type: 'radio',
      name: 'inspection-action',
      value: 'request-more-information',
      checked: false,
      focus: vi.fn()
    }
    const makeOption = (input) => ({
      classList: {
        contains: (className) => className === 'govuk-radios__item'
      },
      querySelector: vi.fn((selector) => {
        if (selector === 'input') {
          return input
        }
        return selector === 'input:checked' && input.checked ? input : null
      })
    })
    const options = Array.from({ length: 6 }, (_, index) =>
      makeOption(index === 5 ? extraInput : { focus: vi.fn() })
    )
    const radios = {
      children: options,
      closest: vi.fn(() => ({ id: 'inspection-action-options' })),
      addEventListener: vi.fn(),
      append: vi.fn((...elements) => radios.children.push(...elements))
    }
    const actionForm = {
      dataset: { notesMaxLength: '1500', draftOwner: 'felixstowe-test' },
      listeners: new Map(),
      addEventListener: vi.fn((event, listener) =>
        actionForm.listeners.set(event, listener)
      ),
      querySelectorAll: vi.fn(() => [extraInput])
    }
    const sessionStorage = createSessionStorage({
      [draftKey]: JSON.stringify({
        owner: 'felixstowe-test',
        savedAt: Date.now(),
        values: { 'inspection-action': 'request-more-information' }
      })
    })

    await initializeApplication({
      actionRadios: [radios],
      actionForm,
      sessionStorage,
      pathname: '/inspection/GB-1'
    })

    const more = radios.children.at(-2)
    const extra = radios.children.at(-1)
    expect(extraInput.checked).toBe(true)
    expect(extra.hidden).toBe(false)
    expect(more.hidden).toBe(true)
  })

  test('replaces a stale draft with the server values shown with errors', async () => {
    const draftKey = 'inspection-action-draft:/inspection/GB-1'
    const addNote = {
      tagName: 'INPUT',
      type: 'radio',
      name: 'inspection-action',
      value: 'add-note',
      checked: true
    }
    const decision = {
      tagName: 'INPUT',
      type: 'radio',
      name: 'inspection-action',
      value: 'issue-decision',
      checked: false
    }
    const actionForm = {
      dataset: { notesMaxLength: '1500', draftOwner: 'felixstowe-test' },
      listeners: new Map(),
      addEventListener: vi.fn((event, listener) =>
        actionForm.listeners.set(event, listener)
      ),
      querySelectorAll: vi.fn(() => [addNote, decision])
    }
    const sessionStorage = createSessionStorage({
      [draftKey]: JSON.stringify({
        owner: 'felixstowe-test',
        savedAt: Date.now(),
        values: { 'inspection-action': 'issue-decision' }
      })
    })

    await initializeApplication({
      actionForm,
      actionErrors: { tagName: 'DIV' },
      sessionStorage,
      pathname: '/inspection/GB-1'
    })

    expect(addNote.checked).toBe(true)
    expect(decision.checked).toBe(false)
    expect(JSON.parse(sessionStorage.items.get(draftKey))).toEqual({
      owner: 'felixstowe-test',
      savedAt: expect.any(Number),
      values: { 'inspection-action': 'add-note' }
    })
  })

  test('does not restore a draft saved by a different user', async () => {
    const draftKey = 'inspection-action-draft:/inspection/GB-1'
    const addNote = {
      tagName: 'INPUT',
      type: 'radio',
      name: 'inspection-action',
      value: 'add-note',
      checked: false
    }
    const actionForm = {
      dataset: { notesMaxLength: '1500', draftOwner: 'felixstowe-test' },
      listeners: new Map(),
      addEventListener: vi.fn((event, listener) =>
        actionForm.listeners.set(event, listener)
      ),
      querySelectorAll: vi.fn(() => [addNote])
    }
    const sessionStorage = createSessionStorage({
      [draftKey]: JSON.stringify({
        owner: 'dover-test',
        values: { 'inspection-action': 'add-note' }
      })
    })

    await initializeApplication({
      actionForm,
      sessionStorage,
      pathname: '/inspection/GB-1'
    })

    expect(addNote.checked).toBe(false)
    expect(sessionStorage.items.has(draftKey)).toBe(false)
  })

  test('cancels pending draft saves and clears drafts when another tab signs out', async () => {
    vi.useFakeTimers()
    const draftKey = 'inspection-action-draft:/inspection/GB-1'
    const notes = {
      tagName: 'TEXTAREA',
      name: 'inspection-action-notes',
      value: ''
    }
    const actionForm = {
      dataset: { notesMaxLength: '1500', draftOwner: 'felixstowe-test' },
      listeners: new Map(),
      addEventListener: vi.fn((event, listener) =>
        actionForm.listeners.set(event, listener)
      ),
      querySelectorAll: vi.fn(() => [notes])
    }
    const channel = { addEventListener: vi.fn(), postMessage: vi.fn() }
    const sessionStorage = createSessionStorage()
    await initializeApplication({
      actionForm,
      broadcastChannel: vi.fn(function () {
        return channel
      }),
      sessionStorage,
      pathname: '/inspection/GB-1'
    })
    const onMessage = channel.addEventListener.mock.calls[0][1]

    notes.value = 'Typed'
    actionForm.listeners.get('input')()
    onMessage({ data: 'signed-out' })
    vi.advanceTimersByTime(250)

    expect(sessionStorage.setItem).not.toHaveBeenCalled()
    expect(sessionStorage.items.has(draftKey)).toBe(false)
    vi.useRealTimers()
  })

  test('stops saving drafts on the open page after sign-out', async () => {
    const draftKey = 'inspection-action-draft:/inspection/GB-1'
    const notes = {
      tagName: 'TEXTAREA',
      name: 'inspection-action-notes',
      value: 'Old notes'
    }
    const actionForm = {
      dataset: { notesMaxLength: '1500', draftOwner: 'felixstowe-test' },
      listeners: new Map(),
      addEventListener: vi.fn((event, listener) =>
        actionForm.listeners.set(event, listener)
      ),
      querySelectorAll: vi.fn(() => [notes])
    }
    const channel = { addEventListener: vi.fn(), postMessage: vi.fn() }
    const sessionStorage = createSessionStorage()
    await initializeApplication({
      actionForm,
      broadcastChannel: vi.fn(function () {
        return channel
      }),
      sessionStorage,
      pathname: '/inspection/GB-1'
    })
    const onMessage = channel.addEventListener.mock.calls[0][1]

    onMessage({ data: 'signed-out' })
    actionForm.listeners.get('change')()

    expect(sessionStorage.items.has(draftKey)).toBe(false)
  })

  test('tells other tabs when the sign-out form is submitted', async () => {
    const channel = { addEventListener: vi.fn(), postMessage: vi.fn() }
    const { documentListeners } = await initializeApplication({
      broadcastChannel: vi.fn(function () {
        return channel
      })
    })

    documentListeners.get('submit')({
      target: { matches: vi.fn((selector) => selector === SIGN_OUT_SELECTOR) }
    })

    expect(channel.postMessage).toHaveBeenCalledWith('signed-out')
  })

  test('removes every action draft on sign-out but keeps other storage', async () => {
    const sessionStorage = createSessionStorage({
      'inspection-action-draft:/inspection/GB-1': '{}',
      'inspection-action-draft:/inspection/GB-2': '{}',
      'cookies-accepted': 'yes'
    })
    const { documentListeners } = await initializeApplication({
      sessionStorage
    })

    documentListeners.get('submit')({
      target: { matches: vi.fn((selector) => selector === SIGN_OUT_SELECTOR) }
    })

    expect(Array.from(sessionStorage.items.keys())).toEqual([
      'cookies-accepted'
    ])
  })

  test('does not clear drafts when a different form is submitted', async () => {
    const draftKey = 'inspection-action-draft:/inspection/GB-1'
    const sessionStorage = createSessionStorage({ [draftKey]: '{}' })
    const { documentListeners } = await initializeApplication({
      sessionStorage
    })

    documentListeners.get('submit')({
      target: { matches: vi.fn(() => false) }
    })

    expect(sessionStorage.items.has(draftKey)).toBe(true)
  })

  test('keeps an in-progress action form across a refresh', async () => {
    const draftKey = 'inspection-action-draft:/inspection/GB-1'
    const addNote = {
      tagName: 'INPUT',
      type: 'radio',
      name: 'inspection-action',
      value: 'add-note',
      checked: false
    }
    const decision = {
      tagName: 'INPUT',
      type: 'radio',
      name: 'inspection-action',
      value: 'issue-decision',
      checked: false
    }
    const notes = {
      tagName: 'TEXTAREA',
      name: 'inspection-action-notes',
      value: ''
    }
    const actionForm = {
      dataset: { notesMaxLength: '1500', draftOwner: 'felixstowe-test' },
      listeners: new Map(),
      addEventListener: vi.fn((event, listener) =>
        actionForm.listeners.set(event, listener)
      ),
      querySelectorAll: vi.fn(() => [addNote, decision, notes])
    }
    const sessionStorage = createSessionStorage({
      [draftKey]: JSON.stringify({
        owner: 'felixstowe-test',
        savedAt: Date.now(),
        values: {
          'inspection-action': 'add-note',
          'inspection-action-notes': 'Kept'
        }
      })
    })

    await initializeApplication({
      actionForm,
      sessionStorage,
      pathname: '/inspection/GB-1'
    })

    expect(addNote.checked).toBe(true)
    expect(decision.checked).toBe(false)
    expect(notes.value).toBe('Kept')
  })

  test('keeps the action form draft on submit and clears it once the success banner shows', async () => {
    const draftKey = 'inspection-action-draft:/inspection/GB-1'
    const addNote = {
      tagName: 'INPUT',
      type: 'radio',
      name: 'inspection-action',
      value: 'add-note',
      checked: true
    }
    const notes = {
      tagName: 'TEXTAREA',
      name: 'inspection-action-notes',
      value: 'Typed'
    }
    const actionForm = {
      dataset: { notesMaxLength: '1500', draftOwner: 'felixstowe-test' },
      listeners: new Map(),
      addEventListener: vi.fn((event, listener) =>
        actionForm.listeners.set(event, listener)
      ),
      querySelectorAll: vi.fn(() => [addNote, notes])
    }
    const sessionStorage = createSessionStorage()

    await initializeApplication({
      actionForm,
      sessionStorage,
      pathname: '/inspection/GB-1'
    })
    actionForm.listeners.get('change')()

    expect(JSON.parse(sessionStorage.items.get(draftKey))).toEqual({
      owner: 'felixstowe-test',
      savedAt: expect.any(Number),
      values: {
        'inspection-action': 'add-note',
        'inspection-action-notes': 'Typed'
      }
    })

    actionForm.listeners.get('submit')({ preventDefault: vi.fn() })
    expect(JSON.parse(sessionStorage.items.get(draftKey)).values).toEqual({
      'inspection-action': 'add-note',
      'inspection-action-notes': 'Typed'
    })
  })

  test('clears the action form draft when the redirected page shows the success banner', async () => {
    const draftKey = 'inspection-action-draft:/inspection/GB-1'
    const sessionStorage = createSessionStorage({
      [draftKey]: JSON.stringify({
        owner: 'felixstowe-test',
        savedAt: Date.now(),
        values: { 'inspection-action-notes': 'Submitted' }
      })
    })
    const actionForm = {
      dataset: { notesMaxLength: '1500', draftOwner: 'felixstowe-test' },
      listeners: new Map(),
      addEventListener: vi.fn(),
      querySelectorAll: vi.fn(() => [])
    }

    await initializeApplication({
      actionForm,
      actionSuccess: {},
      sessionStorage,
      pathname: '/inspection/GB-1'
    })

    expect(sessionStorage.items.has(draftKey)).toBe(false)
  })

  test('debounces draft saves while typing and flushes them on pagehide', async () => {
    vi.useFakeTimers()
    const draftKey = 'inspection-action-draft:/inspection/GB-1'
    const notes = {
      tagName: 'TEXTAREA',
      name: 'inspection-action-notes',
      value: ''
    }
    const actionForm = {
      dataset: { notesMaxLength: '1500', draftOwner: 'felixstowe-test' },
      listeners: new Map(),
      addEventListener: vi.fn((event, listener) =>
        actionForm.listeners.set(event, listener)
      ),
      querySelectorAll: vi.fn(() => [notes])
    }
    const sessionStorage = createSessionStorage()
    const { windowListeners } = await initializeApplication({
      actionForm,
      sessionStorage,
      pathname: '/inspection/GB-1'
    })

    notes.value = 'a'
    actionForm.listeners.get('input')()
    notes.value = 'ab'
    actionForm.listeners.get('input')()
    expect(sessionStorage.setItem).not.toHaveBeenCalled()

    vi.advanceTimersByTime(249)
    expect(sessionStorage.setItem).not.toHaveBeenCalled()
    vi.advanceTimersByTime(1)
    expect(sessionStorage.setItem).toHaveBeenCalledOnce()
    expect(JSON.parse(sessionStorage.items.get(draftKey))).toEqual({
      owner: 'felixstowe-test',
      savedAt: expect.any(Number),
      values: { 'inspection-action-notes': 'ab' }
    })

    notes.value = 'abc'
    actionForm.listeners.get('input')()
    windowListeners.get('pagehide')()
    expect(sessionStorage.items.get(draftKey)).toContain('"abc"')
    vi.useRealTimers()
  })

  test('does not refresh a saved draft on pagehide when nothing changed', async () => {
    vi.useFakeTimers()
    const draftKey = 'inspection-action-draft:/inspection/GB-1'
    const notes = {
      tagName: 'TEXTAREA',
      name: 'inspection-action-notes',
      value: 'saved'
    }
    const actionForm = {
      dataset: { notesMaxLength: '1500', draftOwner: 'felixstowe-test' },
      listeners: new Map(),
      addEventListener: vi.fn((event, listener) =>
        actionForm.listeners.set(event, listener)
      ),
      querySelectorAll: vi.fn(() => [notes])
    }
    const sessionStorage = createSessionStorage()
    const { windowListeners } = await initializeApplication({
      actionForm,
      sessionStorage,
      pathname: '/inspection/GB-1'
    })

    actionForm.listeners.get('input')()
    vi.advanceTimersByTime(250)
    const savedDraft = sessionStorage.items.get(draftKey)
    vi.advanceTimersByTime(60 * 60 * 1000)
    windowListeners.get('pagehide')()
    expect(sessionStorage.setItem).toHaveBeenCalledOnce()
    expect(sessionStorage.items.get(draftKey)).toBe(savedDraft)
    vi.useRealTimers()
  })

  test('saves the latest draft on submit without a second save from the pending timer', async () => {
    vi.useFakeTimers()
    const draftKey = 'inspection-action-draft:/inspection/GB-1'
    const notes = {
      tagName: 'TEXTAREA',
      name: 'inspection-action-notes',
      value: ''
    }
    const actionForm = {
      dataset: { notesMaxLength: '1500' },
      listeners: new Map(),
      addEventListener: vi.fn((event, listener) =>
        actionForm.listeners.set(event, listener)
      ),
      querySelectorAll: vi.fn(() => [notes])
    }
    const sessionStorage = createSessionStorage()
    await initializeApplication({
      actionForm,
      sessionStorage,
      pathname: '/inspection/GB-1'
    })

    notes.value = 'Typed'
    actionForm.listeners.get('input')()
    actionForm.listeners.get('submit')({ preventDefault: vi.fn() })
    vi.advanceTimersByTime(250)

    expect(sessionStorage.setItem).toHaveBeenCalledOnce()
    expect(JSON.parse(sessionStorage.items.get(draftKey)).values).toEqual({
      'inspection-action-notes': 'Typed'
    })
    vi.useRealTimers()
  })

  test('blocks submitting notes over the limit and shows an error summary at the top', async () => {
    const draftKey = 'inspection-action-draft:/inspection/GB-1'
    const notes = {
      tagName: 'TEXTAREA',
      name: 'inspection-action-notes',
      value: 'a'.repeat(1501)
    }
    const actionForm = {
      listeners: new Map(),
      dataset: { notesMaxLength: '1500', draftOwner: 'felixstowe-test' },
      addEventListener: vi.fn((event, listener) =>
        actionForm.listeners.set(event, listener)
      ),
      querySelectorAll: vi.fn(() => [notes])
    }
    const mainElement = { prepend: vi.fn() }
    const sessionStorage = createSessionStorage({
      [draftKey]: JSON.stringify({
        owner: 'felixstowe-test',
        savedAt: Date.now(),
        values: { 'inspection-action-notes': notes.value }
      })
    })
    const event = { preventDefault: vi.fn() }

    await initializeApplication({
      actionForm,
      mainElement,
      sessionStorage,
      pathname: '/inspection/GB-1'
    })
    actionForm.listeners.get('submit')(event)
    actionForm.listeners.get('submit')({ preventDefault: vi.fn() })

    const [row] = mainElement.prepend.mock.calls[0]
    const summary = row.children[0].children[0]
    expect(event.preventDefault).toHaveBeenCalled()
    expect(mainElement.prepend).toHaveBeenCalledTimes(1)
    expect(summary.textContent).toContain(
      'Notes must be 1500 characters or fewer'
    )
    expect(summary.focus).toHaveBeenCalled()
    expect(summary.dataset.module).toBe('govuk-error-summary')
    expect(sessionStorage.items.has(draftKey)).toBe(true)
  })

  test('lists notes and declaration errors together in one summary', async () => {
    const notes = {
      tagName: 'TEXTAREA',
      name: 'inspection-action-notes',
      value: 'a'.repeat(1501)
    }
    const controls = [
      {
        tagName: 'INPUT',
        name: 'inspection-action',
        value: 'issue-decision',
        checked: true
      },
      {
        tagName: 'INPUT',
        name: 'documentary-check-outcome',
        value: 'satisfactory',
        checked: true
      },
      {
        tagName: 'INPUT',
        name: 'inspection-decision-declaration',
        value: 'confirmed',
        checked: false
      },
      notes
    ]
    const actionForm = {
      listeners: new Map(),
      dataset: { notesMaxLength: '1500' },
      addEventListener: vi.fn((event, listener) =>
        actionForm.listeners.set(event, listener)
      ),
      querySelectorAll: vi.fn(() => controls)
    }
    const mainElement = { prepend: vi.fn() }
    const event = { preventDefault: vi.fn() }

    await initializeApplication({
      actionForm,
      mainElement,
      pathname: '/inspection/GB-1'
    })
    actionForm.listeners.get('submit')(event)

    const [row] = mainElement.prepend.mock.calls[0]
    const summary = row.children[0].children[0]
    expect(event.preventDefault).toHaveBeenCalled()
    expect(mainElement.prepend).toHaveBeenCalledTimes(1)
    expect(summary.textContent).toContain(
      'Notes must be 1500 characters or fewer'
    )
    expect(summary.textContent).toContain(
      'Confirm that you are recording the outcome'
    )
  })

  test('omits the decision confirmation error when no outcome is selected', async () => {
    const controls = [
      {
        tagName: 'INPUT',
        name: 'inspection-action',
        value: 'issue-decision',
        checked: true
      },
      {
        tagName: 'INPUT',
        name: 'documentary-check-outcome',
        value: 'satisfactory',
        checked: false
      },
      {
        tagName: 'INPUT',
        name: 'inspection-decision-declaration',
        value: 'confirmed',
        checked: false
      },
      {
        tagName: 'TEXTAREA',
        name: 'inspection-action-notes',
        value: 'a'.repeat(1501)
      }
    ]
    const actionForm = {
      listeners: new Map(),
      dataset: { notesMaxLength: '1500' },
      addEventListener: vi.fn((event, listener) =>
        actionForm.listeners.set(event, listener)
      ),
      querySelectorAll: vi.fn(() => controls)
    }
    const mainElement = { prepend: vi.fn() }

    await initializeApplication({
      actionForm,
      mainElement,
      pathname: '/inspection/GB-1'
    })
    actionForm.listeners.get('submit')({ preventDefault: vi.fn() })

    const [row] = mainElement.prepend.mock.calls[0]
    const summary = row.children[0].children[0]
    expect(summary.textContent).toContain(
      'Select the documentary check outcome'
    )
    expect(summary.textContent).not.toContain('Confirm that you are recording')
  })

  test('counts trailing whitespace towards the notes limit', async () => {
    const notes = {
      tagName: 'TEXTAREA',
      name: 'inspection-action-notes',
      value: `${'a'.repeat(1500)} `
    }
    const controls = [
      {
        tagName: 'INPUT',
        name: 'inspection-action',
        value: 'add-note',
        checked: true
      },
      notes
    ]
    const actionForm = {
      listeners: new Map(),
      dataset: { notesMaxLength: '1500' },
      addEventListener: vi.fn((event, listener) =>
        actionForm.listeners.set(event, listener)
      ),
      querySelectorAll: vi.fn(() => controls)
    }
    const mainElement = { prepend: vi.fn() }
    const event = { preventDefault: vi.fn() }

    await initializeApplication({
      actionForm,
      mainElement,
      pathname: '/inspection/GB-1'
    })
    actionForm.listeners.get('submit')(event)

    const [row] = mainElement.prepend.mock.calls[0]
    const summary = row.children[0].children[0]
    expect(event.preventDefault).toHaveBeenCalled()
    expect(summary.textContent).toContain(
      'Notes must be 1500 characters or fewer'
    )
  })

  test('allows submitting notes at exactly the limit', async () => {
    const draftKey = 'inspection-action-draft:/inspection/GB-1'
    const notes = {
      tagName: 'TEXTAREA',
      name: 'inspection-action-notes',
      value: 'a'.repeat(1500)
    }
    const actionForm = {
      listeners: new Map(),
      dataset: { notesMaxLength: '1500' },
      addEventListener: vi.fn((event, listener) =>
        actionForm.listeners.set(event, listener)
      ),
      querySelectorAll: vi.fn(() => [notes])
    }
    const mainElement = { prepend: vi.fn() }
    const sessionStorage = createSessionStorage({
      [draftKey]: JSON.stringify({ 'inspection-action-notes': notes.value })
    })
    const event = { preventDefault: vi.fn() }

    await initializeApplication({
      actionForm,
      mainElement,
      sessionStorage,
      pathname: '/inspection/GB-1'
    })
    actionForm.listeners.get('submit')(event)

    expect(event.preventDefault).not.toHaveBeenCalled()
    expect(mainElement.prepend).not.toHaveBeenCalled()
    expect(JSON.parse(sessionStorage.items.get(draftKey)).values).toEqual({
      'inspection-action-notes': notes.value
    })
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
      addEventListener: vi.fn(),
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

  test('focuses the selected additional action when Show more is clicked', async () => {
    const selectedFocus = vi.fn()
    const options = Array.from({ length: 4 }, (_, index) => ({
      classList: {
        contains: (className) => className === 'govuk-radios__item'
      },
      querySelector: vi.fn((selector) =>
        index === 3 && selector === 'input:checked'
          ? { focus: vi.fn() }
          : index === 3
            ? { focus: selectedFocus }
            : null
      )
    }))
    const radios = {
      children: options,
      closest: vi.fn(() => ({ id: 'inspection-action-options' })),
      addEventListener: vi.fn(),
      append: vi.fn((...elements) => radios.children.push(...elements))
    }

    await initializeApplication({ actionRadios: [radios] })

    const more = radios.children.at(-2)
    more.listeners.get('click')()

    expect(selectedFocus).toHaveBeenCalledOnce()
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

  test('filters accessible suggestions and submits a selected suggestion', async () => {
    const listeners = new Map()
    const attributes = new Map()
    const optionElements = []
    const listbox = {
      append: vi.fn((option) => optionElements.push(option)),
      hidden: true,
      querySelectorAll: vi.fn(() => optionElements),
      replaceChildren: vi.fn(() => {
        optionElements.length = 0
      })
    }
    const input = {
      addEventListener: vi.fn((event, listener) =>
        listeners.set(event, listener)
      ),
      form: { requestSubmit: vi.fn() },
      focus: vi.fn(),
      id: 'active-search',
      removeAttribute: vi.fn((name) => attributes.delete(name)),
      setAttribute: vi.fn((name, value) => attributes.set(name, value)),
      value: ''
    }
    const clearButtonListeners = new Map()
    const clearButton = {
      addEventListener: vi.fn((event, listener) =>
        clearButtonListeners.set(event, listener)
      ),
      hidden: true
    }
    const status = { textContent: '' }
    const searchContainer = {
      contains: vi.fn((target) => target === input),
      querySelector: vi.fn((selector) => {
        if (selector === '[role="combobox"]') return input
        if (selector === '[role="listbox"]') return listbox
        if (selector === '[data-search-status]') return status
        if (selector === '.inspection-search__clear') return clearButton
        return null
      }),
      querySelectorAll: vi.fn((selector) =>
        selector === '[data-search-option]'
          ? [
              { textContent: 'Frinsa Seafood' },
              { textContent: 'New England Seafood' },
              { textContent: 'GB-IUU-2026-11002' }
            ]
          : []
      )
    }

    const { documentListeners } = await initializeApplication({
      searchContainers: [searchContainer]
    })

    input.value = 'no matching suggestion'
    listeners.get('input')()
    expect(status.textContent).toBe('No suggestions available.')

    input.value = 'frin'
    listeners.get('input')()
    expect(optionElements.map(({ textContent }) => textContent)).toEqual([
      'Frinsa Seafood'
    ])
    expect(
      optionElements[0].children[0].children.map(
        ({ className, textContent }) => ({
          className,
          textContent
        })
      )
    ).toEqual([
      {
        className: 'inspection-search__suggestion-match',
        textContent: 'Frin'
      },
      {
        className: undefined,
        textContent: 'sa Seafood'
      }
    ])
    expect(attributes.get('aria-expanded')).toBe('true')
    expect(status.textContent).toBe('1 suggestion available.')

    documentListeners.get('click')({ target: {} })
    expect(listbox.hidden).toBe(true)
    expect(attributes.get('aria-expanded')).toBe('false')

    listeners.get('click')()
    expect(listbox.hidden).toBe(false)
    expect(attributes.get('aria-expanded')).toBe('true')

    optionElements[0].addEventListener.mock.calls[0][1]()
    expect(input.value).toBe('Frinsa Seafood')
    expect(input.form.requestSubmit).toHaveBeenCalledOnce()
    expect(listbox.hidden).toBe(true)
    expect(attributes.get('aria-expanded')).toBe('false')

    clearButtonListeners.get('click')()
    expect(input.value).toBe('')
    expect(input.focus).toHaveBeenCalledOnce()
    expect(input.form.requestSubmit).toHaveBeenCalledTimes(2)

    input.value = 'sea'
    listeners.get('input')()
    expect(optionElements).toHaveLength(2)

    const pressKey = (key) => {
      const event = { key, preventDefault: vi.fn() }
      listeners.get('keydown')(event)
      return event
    }

    pressKey('ArrowUp')
    expect(optionElements[1].getAttribute('aria-selected')).toBe('true')
    pressKey('ArrowUp')
    expect(optionElements[0].getAttribute('aria-selected')).toBe('true')
    pressKey('ArrowDown')
    expect(optionElements[1].getAttribute('aria-selected')).toBe('true')
    expect(attributes.get('aria-activedescendant')).toBe(optionElements[1].id)

    const escape = pressKey('Escape')
    expect(escape.preventDefault).toHaveBeenCalledOnce()
    expect(listbox.hidden).toBe(true)
    expect(attributes.get('aria-expanded')).toBe('false')
    expect(pressKey('Escape').preventDefault).not.toHaveBeenCalled()

    pressKey('ArrowDown')
    expect(listbox.hidden).toBe(false)
    expect(attributes.get('aria-expanded')).toBe('true')
    expect(optionElements[0].getAttribute('aria-selected')).toBe('true')

    input.value = 'sea'
    listeners.get('input')()
    pressKey('ArrowDown')
    const enter = pressKey('Enter')
    expect(enter.preventDefault).toHaveBeenCalledOnce()
    expect(input.value).toBe('Frinsa Seafood')
    expect(input.form.requestSubmit).toHaveBeenCalledTimes(3)

    input.value = 'sea'
    listeners.get('input')()
    expect(listbox.hidden).toBe(false)
    const tab = pressKey('Tab')
    expect(tab.preventDefault).not.toHaveBeenCalled()
    expect(listbox.hidden).toBe(true)
    expect(attributes.get('aria-expanded')).toBe('false')
    expect(input.form.requestSubmit).toHaveBeenCalledTimes(3)
  })

  test('focuses the error summary when date validation fails', async () => {
    const errorSummary = { focus: vi.fn() }

    await initializeApplication({ errorSummary })

    expect(errorSummary.focus).toHaveBeenCalledOnce()
  })

  test('does not move focus from a validation error to the results heading', async () => {
    const errorSummary = { focus: vi.fn() }
    const resultsHeading = {
      dataset: { resultsTab: 'active' },
      focus: vi.fn(),
      scrollIntoView: vi.fn()
    }
    const { windowListeners } = await initializeApplication({
      hash: '#active-results',
      resultsCounts: { 'active-results': resultsHeading },
      errorSummary
    })

    expect(errorSummary.focus).toHaveBeenCalledOnce()
    expect(windowListeners.has('pageshow')).toBe(false)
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

  test('hides Show less while a selected additional action is shown', async () => {
    let extraIsSelected = false
    const extraInput = { focus: vi.fn() }
    const changeListeners = []
    const options = Array.from({ length: 4 }, (_, index) => ({
      classList: {
        contains: (className) => className === 'govuk-radios__item'
      },
      querySelector: vi.fn((selector) => {
        if (index !== 3) {
          return null
        }
        return selector === 'input:checked'
          ? extraIsSelected
            ? extraInput
            : null
          : extraInput
      })
    }))
    const radios = {
      children: options,
      closest: vi.fn(() => ({ id: 'inspection-action-options' })),
      addEventListener: vi.fn((event, listener) =>
        changeListeners.push(listener)
      ),
      append: vi.fn((...elements) => radios.children.push(...elements))
    }

    await initializeApplication({ actionRadios: [radios] })

    const extra = radios.children.at(-1)
    const less = extra.children.at(-1)
    expect(less.hidden).toBe(false)

    extraIsSelected = true
    changeListeners.forEach((listener) => listener())
    expect(less.hidden).toBe(true)

    extraIsSelected = false
    changeListeners.forEach((listener) => listener())
    expect(less.hidden).toBe(false)
  })

  test('clears the documentary check outcome and declarations when a different action is selected', async () => {
    const actionRadio = {
      value: 'add-note',
      addEventListener: vi.fn()
    }
    const decisionRadio = {
      value: 'issue-decision',
      addEventListener: vi.fn()
    }
    const outcome = { checked: true }
    const declarationCheckbox = { checked: true }

    await initializeApplication({
      actionInputs: [actionRadio, decisionRadio],
      outcomeInputs: [outcome],
      declarationInputs: [declarationCheckbox]
    })

    actionRadio.addEventListener.mock.calls[0][1]()
    expect(outcome.checked).toBe(false)
    expect(declarationCheckbox.checked).toBe(false)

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
