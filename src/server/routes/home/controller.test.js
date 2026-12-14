import { createServer } from '#/server/server.js'
import {
  consignmentController,
  homeController,
  signOutController
} from './controller.js'
import * as cheerio from 'cheerio'

// CDP Testing runs a production build without a service-specific auth override.
vi.hoisted(() => {
  vi.stubEnv('NODE_ENV', 'production')
  vi.stubEnv('ENVIRONMENT', 'test')
  vi.stubEnv('AUTH_MODE', undefined)
  vi.stubEnv('SESSION_CACHE_ENGINE', 'memory')
  vi.stubEnv('LOG_ENABLED', 'false')
})

describe('#homeController', () => {
  let server

  const cookiesFor = (...responses) => {
    const cookies = new Map()
    for (const response of responses) {
      const setCookies = response.headers['set-cookie'] || []
      for (const setCookie of [].concat(setCookies)) {
        const cookie = setCookie.split(';')[0]
        const separator = cookie.indexOf('=')
        cookies.set(cookie.slice(0, separator), cookie.slice(separator + 1))
      }
    }

    return [...cookies.entries()]
      .map(([name, value]) => `${name}=${value}`)
      .join('; ')
  }

  const signInAs = async (mockUser) => {
    const signInPage = await server.inject({
      method: 'GET',
      url: '/mock-auth'
    })
    const $ = cheerio.load(signInPage.payload)
    const signInResponse = await server.inject({
      method: 'POST',
      url: '/mock-auth',
      headers: { cookie: cookiesFor(signInPage) },
      payload: {
        mockUser,
        crumb: $('input[name="crumb"]').val()
      }
    })

    return {
      response: signInResponse,
      cookie: cookiesFor(signInPage, signInResponse)
    }
  }

  const getDashboardAs = async (mockUser, url = '/inspections') => {
    const { cookie } = await signInAs(mockUser)
    return server.inject({
      method: 'GET',
      url,
      headers: { cookie }
    })
  }

  beforeAll(async () => {
    server = await createServer()
    await server.initialize()
  })

  afterAll(async () => {
    await server.stop({ timeout: 0 })
    vi.unstubAllEnvs()
  })

  test('redirects the root route to the dashboard route', async () => {
    const response = await server.inject({ method: 'GET', url: '/' })

    expect(response.statusCode).toBe(302)
    expect(response.headers.location).toBe('/inspections')
  })

  test('redirects to sign-in when there is no signed-in user', async () => {
    const response = await server.inject({
      method: 'GET',
      url: '/inspections'
    })

    expect(response.statusCode).toBe(302)
    expect(response.headers.location).toBe('/mock-auth')
  })

  test('does not register the previous versioned dashboard route', async () => {
    const response = await server.inject({
      method: 'GET',
      url: '/part2/v4/inspections'
    })

    expect(response.statusCode).toBe(404)
  })

  test('does not select a mock identity from a query parameter', async () => {
    const signInPage = await server.inject({
      method: 'GET',
      url: '/mock-auth?mockUser=felixstowe'
    })
    const response = await server.inject({
      method: 'GET',
      url: '/inspections',
      headers: { cookie: cookiesFor(signInPage) }
    })

    expect(signInPage.statusCode).toBe(200)
    expect(response.statusCode).toBe(302)
    expect(response.headers.location).toBe('/mock-auth')
  })

  test('offers the two port users and importer on CDP Testing', async () => {
    const picker = await server.inject('/mock-auth')
    expect(picker.statusCode).toBe(200)
    const $ = cheerio.load(picker.payload)
    const choices = $('input[name="mockUser"]')
      .map((_, input) => $(input).val())
      .get()
    expect(choices.sort()).toEqual([
      'dover-test',
      'felixstowe-test',
      'non-pha-test'
    ])
    expect($('label[for="mock-user-felixstowe-test"]').text()).toContain(
      'Aren Valtoris-Okafor'
    )
    expect($('label[for="mock-user-dover-test"]').text()).toContain(
      'Sefa Quillan-Mirabeau'
    )
  })

  test('denies dashboard access to non-pha-test', async () => {
    const mockUser = 'non-pha-test'
    const { response: signInResponse, cookie } = await signInAs(mockUser)
    const response = await server.inject({
      method: 'GET',
      url: '/inspections',
      headers: { cookie }
    })
    const $ = cheerio.load(signInResponse.payload)

    expect(signInResponse.statusCode).toBe(403)
    expect($('h1').text()).toContain('403')
    expect(response.statusCode).toBe(302)
    expect(response.headers.location).toBe('/mock-auth')
  })

  test('shows account information for the signed-in user', async () => {
    const { cookie } = await signInAs('felixstowe-test')
    const response = await server.inject({
      method: 'GET',
      url: '/account',
      headers: { cookie }
    })
    const $ = cheerio.load(response.payload)

    expect(response.statusCode).toBe(200)
    expect($('h1').text()).toContain('Account information')
    expect($('.govuk-summary-list').text()).toContain('Aren Valtoris-Okafor')
    expect($('.govuk-summary-list').text()).toContain('PHA-FELIXSTOWE')
    expect($('.govuk-summary-list').text()).toContain('FELIXSTOWE')
  })

  test('redirects anonymous account requests to sign-in', async () => {
    const response = await server.inject({ method: 'GET', url: '/account' })

    expect(response.statusCode).toBe(302)
    expect(response.headers.location).toBe('/mock-auth')
  })

  test('denies a PHA session without an assigned port', () => {
    for (const controller of [homeController, consignmentController]) {
      const code = vi.fn()

      controller.handler(
        {
          params: { reference: 'GB-IUU-2026-11002' },
          yar: {
            get: () => ({ roles: ['PHA'] })
          }
        },
        { view: () => ({ code }) }
      )

      expect(code).toHaveBeenCalledWith(403)
    }
  })

  test('selecting a non-PHA user removes previous PHA access', async () => {
    const { cookie, response: signedIn } = await signInAs('dover-test')
    const picker = await server.inject({
      url: '/mock-auth',
      headers: { cookie }
    })
    const $ = cheerio.load(picker.payload)
    const denied = await server.inject({
      method: 'POST',
      url: '/mock-auth',
      headers: { cookie },
      payload: {
        mockUser: 'non-pha-test',
        crumb: $('input[name="crumb"]').val()
      }
    })
    expect(denied.statusCode).toBe(403)
    const dashboard = await server.inject({
      url: '/inspections',
      headers: { cookie: cookiesFor(signedIn, denied) }
    })
    expect(dashboard.statusCode).toBe(302)
    expect(dashboard.headers.location).toBe('/mock-auth')
  })

  test('rejects an unknown mock user during sign-in', async () => {
    const signInPage = await server.inject({
      method: 'GET',
      url: '/mock-auth'
    })
    const $ = cheerio.load(signInPage.payload)
    const response = await server.inject({
      method: 'POST',
      url: '/mock-auth',
      headers: { cookie: cookiesFor(signInPage) },
      payload: {
        mockUser: 'unknown-user',
        crumb: $('input[name="crumb"]').val()
      }
    })

    expect(response.statusCode).toBe(400)
    expect(response.payload).toContain('Choose a valid mock user')
  })

  test('signs out and clears the session', async () => {
    const { response: signInResponse, cookie } =
      await signInAs('felixstowe-test')
    const accountPage = await server.inject({
      method: 'GET',
      url: '/account',
      headers: { cookie }
    })
    const $ = cheerio.load(accountPage.payload)
    const signOutResponse = await server.inject({
      method: 'POST',
      url: '/sign-out',
      headers: { cookie },
      payload: { crumb: $('input[name="crumb"]').val() }
    })
    const afterSignOut = await server.inject({
      method: 'GET',
      url: '/account',
      headers: { cookie: cookiesFor(signInResponse, signOutResponse) }
    })

    expect($('form[action="/sign-out"] button').text()).toContain('Sign out')
    expect(signOutResponse.statusCode).toBe(302)
    expect(signOutResponse.headers.location).toBe('/mock-auth')
    expect(afterSignOut.statusCode).toBe(302)
    expect(afterSignOut.headers.location).toBe('/mock-auth')
  })

  test('sign-out clears the signed-in user and the flash scope', () => {
    const yar = { clear: vi.fn() }
    const h = { redirect: vi.fn().mockReturnValue('redirected') }

    const result = signOutController.handler({ yar }, h)

    expect(yar.clear).toHaveBeenCalledTimes(2)
    expect(yar.clear).toHaveBeenCalledWith('mock-user')
    expect(yar.clear).toHaveBeenCalledWith('inspection-action-flash-scope')
    expect(result).toBe('redirected')
  })

  test('unread flash records cannot be read after signing out and back in', async () => {
    const { cookie } = await signInAs('felixstowe-test')
    const page = await server.inject({
      method: 'GET',
      url: '/inspection/GB-IUU-2026-11002',
      headers: { cookie }
    })
    const $page = cheerio.load(page.payload)
    const crumb = $page('input[name="crumb"]').val()
    const submitted = await server.inject({
      method: 'POST',
      url: '/inspection/GB-IUU-2026-11002/action',
      headers: { cookie },
      payload: { crumb }
    })
    const signOut = await server.inject({
      method: 'POST',
      url: '/sign-out',
      headers: { cookie },
      payload: { crumb }
    })
    const signInPage = await server.inject({
      method: 'GET',
      url: '/mock-auth',
      headers: {
        cookie: cookiesFor({ headers: { 'set-cookie': [cookie] } }, signOut)
      }
    })
    const signedBackIn = await server.inject({
      method: 'POST',
      url: '/mock-auth',
      headers: {
        cookie: cookiesFor({ headers: { 'set-cookie': [cookie] } }, signOut)
      },
      payload: {
        mockUser: 'felixstowe-test',
        crumb: cheerio.load(signInPage.payload)('input[name="crumb"]').val()
      }
    })
    const sessionCookie = cookiesFor(
      { headers: { 'set-cookie': [cookie] } },
      signOut,
      signedBackIn
    )

    const returned = await server.inject({
      method: 'GET',
      url: submitted.headers.location,
      headers: { cookie: sessionCookie }
    })

    expect(returned.statusCode).toBe(200)
    expect(cheerio.load(returned.payload)('.govuk-error-summary')).toHaveLength(
      0
    )
  })

  test('shows only submitted notifications for the signed-in PHA port', async () => {
    const response = await getDashboardAs('felixstowe-test')
    const $ = cheerio.load(response.payload)

    expect(response.statusCode).toBe(200)
    expect($('.govuk-inset-text [onclick]')).toHaveLength(0)
    expect($('.govuk-inset-text').text()).toContain('Inspection guidance')
    expect(response.payload).toContain(
      'Signed in as Aren Valtoris-Okafor, Port of Felixstowe Port Health Authority'
    )
    expect(response.payload).toContain('GB-IUU-2026-11002')
    expect(response.payload).not.toContain('GB-IUU-2026-21001')
    expect(response.payload).not.toContain('GB-IUU-2026-21003')
    expect($('#active .inspection-dashboard__reference')).toHaveLength(10)
    $('.inspection-dashboard__reference').each((_, reference) => {
      expect(reference.tagName).toBe('a')
      expect($(reference).attr('href')).toMatch(
        new RegExp(
          `^/inspection/${$(reference).text().trim()}\\?returnUrl=%2Finspections`
        )
      )
    })
    expect($('tr[role="link"], tr[data-row-href]')).toHaveLength(0)
    expect($('nav a[href="/about"]')).toHaveLength(0)
    expect($('nav a[href="/"]')).toHaveLength(0)
  })

  test('sort controls share the filter form and its apply button', async () => {
    const response = await getDashboardAs(
      'felixstowe-test',
      '/inspections?tab=active&search=GB-IUU-2026-11002&filter-status=SUBMITTED'
    )
    const $ = cheerio.load(response.payload)
    const sortForm = $('[data-inspection-sort-form]').first()

    expect(response.statusCode).toBe(200)
    expect($('[data-inspection-sort-form]')).toHaveLength(2)
    expect(sortForm.find('select[name="sort-by"]')).toHaveLength(1)
    expect(sortForm.find('select[name="sort-order"]')).toHaveLength(1)
    expect(sortForm.find('button[type="submit"]').text()).toContain('Apply')
    expect(
      sortForm
        .find('button')
        .filter((_, button) => $(button).text().includes('Apply'))
    ).toHaveLength(1)
    expect(sortForm.text()).toContain('Sort')
    expect(sortForm.find('input[name="search"]').attr('value')).toBe(
      'GB-IUU-2026-11002'
    )
    expect(sortForm.find('select[name="filter-status"]')).toHaveLength(1)
  })

  test('each filter panel applies search, filters, and sorting on its own tab', async () => {
    const response = await getDashboardAs(
      'felixstowe-test',
      '/inspections?tab=completed&quick-filter=completed-today'
    )
    const $ = cheerio.load(response.payload)
    for (const tab of ['active', 'completed']) {
      const form = $(
        `#${tab} form[aria-label="Search and filter consignments"]`
      )
      expect(form.attr('action')).toBe(`/inspections#${tab}-results`)
      expect(form.find('[name="tab"]').val()).toBe(tab)
      expect(form.find('[value="completed-today"]')).toHaveLength(
        tab === 'completed' ? 1 : 0
      )
      expect(form.find('option[value="COMPLETED"]')).toHaveLength(0)
      expect(
        form.find('button[name="clear-filters"][value="true"]').text()
      ).toContain('Clear all')
      expect(
        form
          .find('button[name="clear-filters"][value="true"]')
          .attr('formnovalidate')
      ).toBeDefined()
      expect(form.find('[name="sort-by"]')).toHaveLength(1)
      expect(form.find('[name="sort-order"]')).toHaveLength(1)
    }

    const clearedResponse = await getDashboardAs(
      'felixstowe-test',
      '/inspections?tab=completed&clear-filters=true&search=GB-IUU-2026-11002&quick-filter=completed-today&source=notification-link'
    )
    const cleared = cheerio.load(clearedResponse.payload)
    const completedForm = cleared(
      '#completed form[aria-label="Search and filter consignments"]'
    )

    expect(clearedResponse.statusCode).toBe(200)
    expect(completedForm.find('[name="tab"]').val()).toBe('completed')
    expect(completedForm.find('[name="search"]').val()).toBe('')
    expect(completedForm.find('[name="quick-filter"]')).toHaveLength(0)
    expect(completedForm.find('[name="source"]').val()).toBe(
      'notification-link'
    )
  })

  test('keeps invalid filters scoped to the dashboard that submitted them', async () => {
    const { cookie } = await signInAs('felixstowe-test')
    const franceResponse = await server.inject({
      url: '/inspections?tab=active&filter-origin=France',
      headers: { cookie }
    })
    const francePage = cheerio.load(franceResponse.payload)
    const appliedQuery = francePage(
      '#active form[aria-label="Search and filter consignments"] [name="applied-query"]'
    ).val()

    await server.inject({
      url: '/inspections?tab=active&filter-origin=Iceland',
      headers: { cookie }
    })

    const submittedQuery = new URLSearchParams({
      tab: 'active',
      'filter-origin': 'France',
      'filter-arrival-from': '2026-11-24',
      'filter-arrival-to': '2026-11-23',
      'applied-query': appliedQuery
    })
    const invalidResponse = await server.inject({
      url: `/inspections?${submittedQuery}`,
      headers: { cookie }
    })
    const invalidPage = cheerio.load(invalidResponse.payload)
    const getReferences = ($) =>
      $('#active .inspection-dashboard__reference')
        .map((_, reference) => $(reference).text().trim())
        .get()
    const activeFilters = invalidPage(
      '#active .inspection-dashboard__active-filters'
    ).text()

    expect(invalidResponse.statusCode).toBe(200)
    expect(getReferences(invalidPage)).toEqual(getReferences(francePage))
    expect(activeFilters).toContain('Exporting country: France')
    expect(activeFilters).not.toContain('Exporting country: Iceland')
    expect(
      invalidPage(
        '#active form[aria-label="Search and filter consignments"] [name="applied-query"]'
      ).val()
    ).toContain('filter-origin=France')
  })

  test('keeps every value of a repeated filter when redirecting a completed-tab status filter', async () => {
    const response = await getDashboardAs(
      'felixstowe-test',
      '/inspections?tab=completed&filter-status=REQUIRES_DOCUMENT_CHECK&filter-origin=France&filter-origin=Canada'
    )

    expect(response.statusCode).toBe(302)
    expect(
      new URL(response.headers.location, 'http://x').searchParams.getAll(
        'filter-origin'
      )
    ).toEqual(['France', 'Canada'])
  })

  test('redirects a completed-tab status filter to active while retaining other filters', async () => {
    const response = await getDashboardAs(
      'felixstowe-test',
      '/inspections?tab=completed&filter-status=REQUIRES_DOCUMENT_CHECK&filter-origin=France'
    )

    expect(response.statusCode).toBe(302)
    expect(response.headers.location).toBe(
      '/inspections?filter-status=REQUIRES_DOCUMENT_CHECK&filter-origin=France&tab=active#active-results'
    )

    const dashboard = await getDashboardAs(
      'felixstowe-test',
      response.headers.location
    )
    const $ = cheerio.load(dashboard.payload)
    const activeForm = $(
      '#active form[aria-label="Search and filter consignments"]'
    )

    expect(dashboard.statusCode).toBe(200)
    expect(
      $('.govuk-tabs__list-item--selected a').attr('data-dashboard-href')
    ).toContain('tab=active')
    expect(activeForm.find('[name="filter-status"]').val()).toBe(
      'REQUIRES_DOCUMENT_CHECK'
    )
    expect(activeForm.find('[name="filter-origin"]').val()).toBe('France')
    expect(
      $('#active .inspection-dashboard__status')
        .map((_, element) => $(element).text().trim())
        .get()
        .every((status) => status === 'Requires document check')
    ).toBe(true)
  })

  test('preserves applied filters when a completed-tab status submission has a reversed arrival range', async () => {
    const { cookie } = await signInAs('felixstowe-test')
    const applied = await server.inject({
      url: '/inspections?tab=completed&filter-origin=France',
      headers: { cookie }
    })
    const expectedActive = await server.inject({
      url: '/inspections?tab=active&filter-origin=France',
      headers: { cookie }
    })
    const appliedPage = cheerio.load(applied.payload)
    const expectedActivePage = cheerio.load(expectedActive.payload)
    const appliedQuery = appliedPage(
      '#completed form[aria-label="Search and filter consignments"] [name="applied-query"]'
    ).val()
    const submittedQuery = new URLSearchParams({
      tab: 'completed',
      'filter-status': 'REQUIRES_DOCUMENT_CHECK',
      'filter-origin': 'France',
      'filter-arrival-from': '2026-11-24',
      'filter-arrival-to': '2026-11-23',
      'applied-query': appliedQuery
    })
    const invalid = await server.inject({
      url: `/inspections?${submittedQuery}`,
      headers: { cookie }
    })
    const redirectUrl = new URL(invalid.headers.location, 'http://localhost')
    const redirected = await server.inject({
      url: `${redirectUrl.pathname}${redirectUrl.search}${redirectUrl.hash}`,
      headers: { cookie }
    })
    const redirectedPage = cheerio.load(redirected.payload)
    const references = (page, tab) =>
      page(`#${tab} .inspection-dashboard__reference`)
        .map((_index, element) => page(element).text().trim())
        .get()
    const activeFilters = redirectedPage(
      '#active .inspection-dashboard__active-filters'
    ).text()

    expect(invalid.statusCode).toBe(302)
    expect(redirectUrl.searchParams.get('applied-query')).toBe(appliedQuery)
    expect(redirected.statusCode).toBe(200)
    expect(references(redirectedPage, 'active')).toEqual(
      references(expectedActivePage, 'active')
    )
    expect(activeFilters).toContain('Exporting country: France')
    expect(activeFilters).not.toContain('Status: Requires document check')
  })

  test('removes status from the completed-tab link while retaining other filters', async () => {
    const response = await getDashboardAs(
      'felixstowe-test',
      '/inspections?tab=active&filter-status=IN_PROGRESS&filter-origin=France&search=North'
    )
    const $ = cheerio.load(response.payload)
    const completedHref = new URL(
      $('.govuk-tabs__tab[data-dashboard-href*="tab=completed"]').attr(
        'data-dashboard-href'
      ),
      'http://example.test'
    )

    expect(completedHref.searchParams.get('tab')).toBe('completed')
    expect(completedHref.searchParams.has('filter-status')).toBe(false)
    expect(completedHref.searchParams.get('filter-origin')).toBe('France')
    expect(completedHref.searchParams.get('search')).toBe('North')

    const completedDashboard = await getDashboardAs(
      'felixstowe-test',
      `${completedHref.pathname}${completedHref.search}`
    )
    const completed = cheerio.load(completedDashboard.payload)
    const completedForm = completed(
      '#completed form[aria-label="Search and filter consignments"]'
    )

    expect(completedForm.find('[name="filter-status"]').val()).toBe('__all__')
    expect(completedForm.find('[name="filter-origin"]').val()).toBe('France')
    expect(completedForm.find('[name="search"]').val()).toBe('North')
  })

  test('keeps each results count focusable and immediately before its results table', async () => {
    const response = await getDashboardAs(
      'felixstowe-test',
      '/inspections?search=GB-IUU-2026-11002'
    )
    const $ = cheerio.load(response.payload)
    for (const [tab, expected] of [
      ['active', 'Showing 1 result'],
      ['completed', 'Showing 0 results']
    ]) {
      const count = $(`#${tab}-results`)
      expect(count.text().trim()).toBe(expected)
      expect(count.attr('tabindex')).toBe('-1')
      expect(count.parent().next().is('table')).toBe(true)
    }
  })

  test('the In progress card sets the editable form status on top of existing state', async () => {
    const { cookie } = await signInAs('felixstowe-test')
    const loadDashboard = async (url) => {
      const response = await server.inject({ url, headers: { cookie } })
      expect(response.statusCode).toBe(200)
      return cheerio.load(response.payload)
    }
    const before = await loadDashboard(
      '/inspections?sort-by=reference&sort-order=desc'
    )
    const link = before(
      '.inspection-dashboard__summary-card:contains("In progress") [data-summary-link]'
    ).attr('href')
    const $ = await loadDashboard(link.split('#')[0])
    const form = $('#active form[aria-label="Search and filter consignments"]')

    expect(form.find('[name="filter-status"]').val()).toBe('IN_PROGRESS')
    expect(form.find('[name="sort-by"]').val()).toBe('reference')
    expect(form.find('[name="sort-order"]').val()).toBe('desc')
    expect($('#active [name="quick-filter"]')).toHaveLength(0)
    expect($('#active .inspection-dashboard__filter-chip')).toHaveLength(1)
    expect($('#active .inspection-dashboard__filter-chip').text()).toContain(
      'Status: In progress'
    )
    expect(
      $(
        '.inspection-dashboard__summary-card:contains("In progress") [data-summary-link]'
      ).text()
    ).toContain('Remove filter')

    form.find('[name="filter-status"]').val('REQUIRES_DOCUMENT_CHECK')
    const after = await loadDashboard(`/inspections?${form.serialize()}`)
    const statuses = after('#active .inspection-dashboard__status')
      .map((_, el) => after(el).text().trim())
      .get()
    expect(new Set(statuses)).toEqual(new Set(['Requires document check']))
    expect(after('#active .inspection-dashboard__filter-chip')).toHaveLength(1)
  })

  test('shows more notifications without losing search, filter, or sort state', async () => {
    const query =
      '?tab=active&search=GB-IUU-2026-110&sort-by=reference&sort-order=desc'
    const firstPage = await getDashboardAs(
      'felixstowe-test',
      `/inspections${query}`
    )
    const $firstPage = cheerio.load(firstPage.payload)
    const showMoreHref = $firstPage('a.govuk-button--secondary').attr('href')

    expect($firstPage('#active .inspection-dashboard__reference')).toHaveLength(
      10
    )
    expect(showMoreHref).toContain('search=GB-IUU-2026-110')
    expect(showMoreHref).toContain('sort-by=reference')
    expect(showMoreHref).toContain('sort-order=desc')
    expect(showMoreHref).toContain('page=2#active-next-batch')

    const secondPage = await getDashboardAs('felixstowe-test', showMoreHref)
    const $secondPage = cheerio.load(secondPage.payload)

    expect(
      $secondPage('#active .inspection-dashboard__reference')
    ).toHaveLength(20)
    expect($secondPage('#active-next-batch')).toHaveLength(1)
    expect($secondPage('a.govuk-button--secondary').text()).toContain(
      'Show more'
    )
    const nextPageHref = $secondPage('a.govuk-button--secondary').attr('href')
    expect(nextPageHref).toContain('search=GB-IUU-2026-110')
    expect(nextPageHref).toContain('page=3#active-next-batch')
    expect($secondPage('#active-results').text()).toMatch(
      /Showing\s+20\s+of\s+\d+\s+results/
    )
  })

  test('opens a scoped consignment overview from its reference', async () => {
    const response = await getDashboardAs(
      'felixstowe-test',
      '/inspection/GB-IUU-2026-11002'
    )
    const $ = cheerio.load(response.payload)

    expect(response.statusCode).toBe(200)
    expect($('h1').text()).toContain('Consignment GB-IUU-2026-11002')
    expect(response.payload).toContain('New England Seafood International Ltd')
    expect(response.payload).toContain('Skipjack tuna')
    expect(
      $('.inspection-overview__summary-card').eq(3).text().replace(/\s+/g, ' ')
    ).toContain('PENDRUC - IMO 9741102')
    expect($('.inspection-overview__summary-card').eq(3).text()).toContain(
      'Container:'
    )
    expect($('.inspection-overview__summary-card').eq(3).text()).toContain(
      'MSCU2205101'
    )
    expect($('.inspection-overview__summary-card').eq(0).text()).toContain(
      'Felixstowe'
    )
    expect($('.inspection-overview__summary-card').eq(1).text()).toContain(
      'EORI: GB123456789012'
    )
    expect(response.payload).toContain('Catch certificates')
    expect($('.inspection-overview__summary-card')).toHaveLength(5)
    expect($('#recent-change-heading').text()).toContain('Recent changes')
    expect($('.inspection-overview__recent-change-timeline')).toHaveLength(1)
    expect($('.inspection-overview__recent-change-timeline').text()).toContain(
      'Port Health Authority'
    )
    expect($('.inspection-overview__recent-change-timeline').text()).toContain(
      'Inspector status changed to Requires document check'
    )
    expect($('#evidence-heading').text()).toContain('Evidence')
    expect($('#weight-heading').text()).toContain('Commodity weight comparison')
    expect($('.inspection-overview__comparison-table')).toHaveLength(1)
    expect(
      $('form[action="/inspection/GB-IUU-2026-11002/action"]')
    ).toHaveLength(1)
    expect(
      $(
        'form[action="/inspection/GB-IUU-2026-11002/action"] input[type="checkbox"]'
      )
    ).toHaveLength(3)
    expect(
      $(
        'form[action="/inspection/GB-IUU-2026-11002/action"] label[for="inspection-decision-declaration"]'
      ).text()
    ).toContain(
      'I confirm this records the outcome of my IUU control check and that the decision will be shared with the importer.'
    )
    expect(
      $(
        'form[action="/inspection/GB-IUU-2026-11002/action"] input[type="file"]'
      )
    ).toHaveLength(0)
  })

  test('opens the notification history placeholder with only its heading and reference', async () => {
    const response = await getDashboardAs(
      'felixstowe-test',
      '/inspection/GB-IUU-2026-11002/history'
    )
    const $ = cheerio.load(response.payload)

    expect(response.statusCode).toBe(200)
    expect($('h1').text()).toBe('Notification history')
    expect($('.govuk-caption-l').text()).toBe('GB-IUU-2026-11002')
    expect($('.moj-timeline')).toHaveLength(0)
  })

  test('returns not found for a history page without a matching consignment', async () => {
    const response = await getDashboardAs(
      'felixstowe-test',
      '/inspection/GB-IUU-2026-21001/history'
    )

    expect(response.statusCode).toBe(404)
  })

  test('shows schema-backed references and unavailable certificate details', async () => {
    const overviewResponse = await getDashboardAs(
      'felixstowe-test',
      '/inspection/GB-IUU-2026-11002'
    )
    const $overview = cheerio.load(overviewResponse.payload)
    const certificateLink = $overview('.govuk-summary-list__row')
      .filter((_, row) =>
        $overview(row)
          .find('.govuk-summary-list__key')
          .text()
          .includes('Catch certificates')
      )
      .find('a')
      .first()
    const certificateReference = certificateLink.text()

    expect(certificateLink.attr('href')).toBe(
      `/inspection/GB-IUU-2026-11002/evidence/catch-certificate/${certificateReference}`
    )

    const response = await getDashboardAs(
      'felixstowe-test',
      certificateLink.attr('href')
    )
    const $ = cheerio.load(response.payload)

    expect(response.statusCode).toBe(200)
    expect($('h1').text()).toBe(certificateReference)
    expect($('.govuk-caption-l').text()).toBe('Catch certificate')
    expect($('.govuk-summary-list__row').eq(2).find('dd').text().trim()).toBe(
      'GB-IUU-2026-11002'
    )
    expect($('.govuk-summary-list').text()).toContain('Certificate status')
    expect($('.govuk-summary-list').text()).toContain('Processing status')
    expect($('.govuk-summary-list').text()).toContain('Validation status')
    expect($('.govuk-summary-list').text()).toContain('Issued by')
    expect($('body').text()).not.toContain('Not available yet')
    expect(
      $('.govuk-heading-l, .govuk-summary-card__title')
        .map((_, heading) => $(heading).text())
        .get()
    ).toEqual([
      'Species',
      'Catch certificate number',
      'Catch area',
      'Fishing gear',
      'Weight/quantity',
      'Vessel ID and flag state',
      'Vessel',
      'Exporter details',
      'Importer details',
      'Importer agent details',
      'Importer declaration',
      'Transport details'
    ])
    const sectionFields = (title) =>
      $('.govuk-summary-card')
        .filter(
          (_, card) =>
            $(card).find('.govuk-summary-card__title').text().trim() === title
        )
        .find('.govuk-summary-list__key')
        .map((_, label) => $(label).text().trim())
        .get()
    const expectedFieldsBySection = {
      'Catch certificate number': [
        'Document number',
        'Validating authority name',
        'Validating authority address'
      ],
      'Catch area': ['Catch area', 'Catch date from', 'Catch date to'],
      'Fishing gear': ['Fishing license no.', 'Fishing gear'],
      'Vessel ID and flag state': [
        'Vessel name',
        'Flag - home port and registration number',
        'Call sign',
        'IMO number or other unique identifier'
      ],
      Vessel: ['Vessel licence validity end date'],
      'Exporter details': ['Name of exporter', 'Exporter address'],
      'Importer details': [
        'Importer company',
        'Importer name',
        'Importer address',
        'Importer EORI number',
        'Importer contact details'
      ],
      'Importer agent details': [
        'Importer representative company',
        'Importer representative name',
        'Importer representative address',
        'Importer representative EORI number',
        'Importer representative contact details'
      ],
      'Importer declaration': [
        'Product description',
        'CN code',
        'Net weight in kg',
        'Net fishery product weight in kg'
      ],
      'Transport details': [
        'Port of landing',
        'Date of landing',
        'Name',
        'Address',
        'Means of transport upon arrival',
        'Transport document reference',
        'Country of exportation port/airport/other point of departure',
        'Point of destination',
        'Container numbers'
      ]
    }

    for (const [section, expectedFields] of Object.entries(
      expectedFieldsBySection
    )) {
      expect(sectionFields(section)).toEqual(expectedFields)
    }
    const speciesCount = $('.govuk-table__body tr').length
    expect(
      $('thead .govuk-table__header')
        .map((_, label) => $(label).text().trim())
        .get()
    ).toEqual(['Species', 'Product code'])
    expect(sectionFields('Weight/quantity')).toEqual([
      'Estimated weight to be landed in kg',
      'Net catch weight in kg',
      'Verified weight landed in kg',
      ...Array(speciesCount).fill('Total declared volume per species'),
      ...Array(speciesCount).fill('Declared volume per species per trip'),
      'Species per trip'
    ])
    expect(
      $('.govuk-summary-card')
        .filter(
          (_, card) =>
            $(card).find('.govuk-summary-card__title').text().trim() ===
            'Catch certificate number'
        )
        .find('.govuk-summary-list__value')
        .first()
        .text()
        .trim()
    ).toBe(certificateReference)
    expect(
      $('.govuk-summary-card')
        .filter(
          (_, card) =>
            $(card).find('.govuk-summary-card__title').text().trim() ===
            'Importer details'
        )
        .text()
    ).toContain('Importer EORI number')
    expect(speciesCount).toBeGreaterThan(0)
    expect($('a.govuk-button').attr('href')).toBe(
      `/inspection/GB-IUU-2026-11002/evidence/catch-certificate/${encodeURIComponent(certificateReference)}/file`
    )

    const pdfResponse = await getDashboardAs(
      'felixstowe-test',
      $('a.govuk-button').attr('href')
    )
    expect(pdfResponse.statusCode).toBe(200)
    expect(pdfResponse.headers['content-type']).toContain('application/pdf')
    expect(pdfResponse.headers['content-disposition']).toBe(
      `inline; filename=${encodeURIComponent(`${certificateReference}.pdf`)}`
    )
    expect(pdfResponse.payload.slice(0, 4)).toBe('%PDF')
  })

  test('does not serve a catch certificate PDF outside its consignment scope', async () => {
    const invalidPdfUrls = [
      '/inspection/GB-IUU-2026-11002/evidence/catch-certificate/CC-ES-21002-01/file',
      '/inspection/GB-IUU-2026-99999/evidence/catch-certificate/CC-FR-11002-01/file'
    ]

    for (const url of invalidPdfUrls) {
      const response = await getDashboardAs('felixstowe-test', url)

      expect(response.statusCode).toBe(404)
    }
  })

  test('provides previous and next links between catch certificates', async () => {
    const overviewResponse = await getDashboardAs(
      'felixstowe-test',
      '/inspection/GB-IUU-2026-11003'
    )
    const $overview = cheerio.load(overviewResponse.payload)
    const certificateLinks = $overview('.govuk-summary-list__row')
      .filter((_, row) =>
        $overview(row)
          .find('.govuk-summary-list__key')
          .text()
          .includes('Catch certificates')
      )
      .find('a')
      .map((_, link) => $overview(link).attr('href'))
      .get()
    const response = await getDashboardAs(
      'felixstowe-test',
      certificateLinks[1]
    )
    const $ = cheerio.load(response.payload)

    expect(response.statusCode).toBe(200)
    expect($('.govuk-pagination__prev a').text()).toContain('Previous')
    expect($('.govuk-pagination__prev a').text()).toContain(
      certificateLinks[0].split('/').at(-1)
    )
    expect($('.govuk-pagination__next a').text()).toContain('Next')
    expect($('.govuk-pagination__next a').text()).toContain(
      certificateLinks[2].split('/').at(-1)
    )
    expect($('.govuk-pagination__prev a').attr('href')).toBe(
      certificateLinks[0]
    )
    expect($('.govuk-pagination__next a').attr('href')).toBe(
      certificateLinks[2]
    )
  })

  test('shows mock species rows for catch certificates', async () => {
    const overviewResponse = await getDashboardAs(
      'felixstowe-test',
      '/inspection/GB-IUU-2026-11004'
    )
    const $overview = cheerio.load(overviewResponse.payload)
    const certificateHref = $overview('.govuk-summary-list__row')
      .filter((_, row) =>
        $overview(row)
          .find('.govuk-summary-list__key')
          .text()
          .includes('Catch certificates')
      )
      .find('a')
      .first()
      .attr('href')
    const response = await getDashboardAs('felixstowe-test', certificateHref)
    const $ = cheerio.load(response.payload)
    const rows = $('.govuk-table__body tr')

    expect(response.statusCode).toBe(200)
    expect(rows.length).toBeGreaterThan(0)
    expect(rows.find('th').first().text().trim()).not.toBe('')
    expect($('body').text()).not.toContain('Not available yet')
  })

  test('gives each catch certificate in a consignment its own mock validation status', async () => {
    const overviewResponse = await getDashboardAs(
      'felixstowe-test',
      '/inspection/GB-IUU-2026-11003'
    )
    const $overview = cheerio.load(overviewResponse.payload)
    const certificateLinks = $overview('.govuk-summary-list__row')
      .filter((_, row) =>
        $overview(row)
          .find('.govuk-summary-list__key')
          .text()
          .includes('Catch certificates')
      )
      .find('a')
      .map((_, link) => $overview(link).attr('href'))
      .get()
    const validationStatuses = []
    for (const href of certificateLinks.slice(0, 2)) {
      const $ = cheerio.load(
        (await getDashboardAs('felixstowe-test', href)).payload
      )
      validationStatuses.push(
        $('.govuk-summary-list__row')
          .filter(
            (_, row) => $(row).find('dt').text().trim() === 'Validation status'
          )
          .find('dd')
          .text()
          .trim()
      )
    }

    expect(validationStatuses[0]).not.toBe(validationStatuses[1])
  })

  test('shows mock vessel details for catch certificates', async () => {
    const overviewResponse = await getDashboardAs(
      'felixstowe-test',
      '/inspection/GB-IUU-2026-11005'
    )
    const $overview = cheerio.load(overviewResponse.payload)
    const certificateHref = $overview('.govuk-summary-list__row')
      .filter((_, row) =>
        $overview(row)
          .find('.govuk-summary-list__key')
          .text()
          .includes('Catch certificates')
      )
      .find('a')
      .first()
      .attr('href')
    const response = await getDashboardAs('felixstowe-test', certificateHref)
    const $ = cheerio.load(response.payload)
    const vesselDetails = $('.govuk-summary-card')
      .filter(
        (_, card) =>
          $(card).find('.govuk-summary-card__title').text().trim() ===
          'Vessel ID and flag state'
      )
      .text()

    expect(response.statusCode).toBe(200)
    expect(vesselDetails).toContain('Flag - home port and registration number')
    expect(vesselDetails).not.toContain('Not available yet')
  })

  test('returns not found for an evidence reference outside the consignment', async () => {
    const response = await getDashboardAs(
      'felixstowe-test',
      '/inspection/GB-IUU-2026-11002/evidence/catch-certificate/CC-ES-21002-01'
    )

    expect(response.statusCode).toBe(404)
  })

  test('enables the inspection action form with a CSRF token', async () => {
    const response = await getDashboardAs(
      'felixstowe-test',
      '/inspection/GB-IUU-2026-11002'
    )
    const $ = cheerio.load(response.payload)
    const form = $('form[action="/inspection/GB-IUU-2026-11002/action"]')

    expect(form.find('input[type="hidden"][name="crumb"]').val()).toBeTruthy()
    expect(form.find('button[type="submit"]').is('[disabled]')).toBe(false)
    expect($('.govuk-inset-text').text()).toContain(
      'This form is for demonstration purposes only.'
    )
  })

  test('limits inspection action notes to 1500 characters with a character count', async () => {
    const { cookie } = await signInAs('felixstowe-test')
    const page = await server.inject({
      method: 'GET',
      url: '/inspection/GB-IUU-2026-11002',
      headers: { cookie }
    })
    const $ = cheerio.load(page.payload)
    const characterCount = $(
      'textarea[name="inspection-action-notes"]'
    ).closest('[data-module="govuk-character-count"]')

    expect(characterCount).toHaveLength(1)
    expect(characterCount.attr('data-maxlength')).toBe('1500')
    expect($('form[data-notes-max-length]').attr('data-notes-max-length')).toBe(
      '1500'
    )
  })

  test('rejects an inspection action without a selected action and shows an error summary', async () => {
    const { cookie } = await signInAs('felixstowe-test')
    const page = await server.inject({
      method: 'GET',
      url: '/inspection/GB-IUU-2026-11002',
      headers: { cookie }
    })
    const $page = cheerio.load(page.payload)
    const response = await server.inject({
      method: 'POST',
      url: '/inspection/GB-IUU-2026-11002/action',
      headers: { cookie },
      payload: { crumb: $page('input[name="crumb"]').val() }
    })

    expect(response.statusCode).toBe(302)
    expect(response.headers.location).toMatch(
      /^\/inspection\/GB-IUU-2026-11002\?errorToken=[0-9a-f-]{36}$/
    )
    const returned = await server.inject({
      method: 'GET',
      url: response.headers.location,
      headers: { cookie }
    })
    const $ = cheerio.load(returned.payload)
    expect($('.govuk-error-summary').text()).toContain(
      'Select what you would like to do'
    )
  })

  test('keeps the submitted action form values when the submission has errors', async () => {
    const { cookie } = await signInAs('felixstowe-test')
    const page = await server.inject({
      method: 'GET',
      url: '/inspection/GB-IUU-2026-11002',
      headers: { cookie }
    })
    const crumb = cheerio.load(page.payload)('input[name="crumb"]').val()

    const submitted = await server.inject({
      method: 'POST',
      url: '/inspection/GB-IUU-2026-11002/action',
      headers: { cookie },
      payload: {
        crumb,
        'inspection-action': 'refer-to-enforcement',
        'inspection-action-notes': 'Kept note'
      }
    })
    const returned = await server.inject({
      method: 'GET',
      url: submitted.headers.location,
      headers: { cookie }
    })
    const $ = cheerio.load(returned.payload)

    expect($('input[name="inspection-action"]:checked').val()).toBe(
      'refer-to-enforcement'
    )
    expect($('textarea[name="inspection-action-notes"]').text()).toContain(
      'Kept note'
    )
  })

  test('does not keep submitted notes in the session after the errors have been shown', async () => {
    const { cookie } = await signInAs('felixstowe-test')
    const page = await server.inject({
      method: 'GET',
      url: '/inspection/GB-IUU-2026-11002',
      headers: { cookie }
    })
    const crumb = cheerio.load(page.payload)('input[name="crumb"]').val()

    const submitted = await server.inject({
      method: 'POST',
      url: '/inspection/GB-IUU-2026-11002/action',
      headers: { cookie },
      payload: {
        crumb,
        'inspection-action': 'refer-to-enforcement',
        'inspection-action-notes': 'Sensitive note'
      }
    })
    const shown = await server.inject({
      method: 'GET',
      url: submitted.headers.location,
      headers: { cookie }
    })
    const again = await server.inject({
      method: 'GET',
      url: submitted.headers.location,
      headers: { cookie }
    })
    const $ = cheerio.load(again.payload)

    expect(
      cheerio
        .load(shown.payload)('textarea[name="inspection-action-notes"]')
        .text()
    ).toContain('Sensitive note')
    expect($('textarea[name="inspection-action-notes"]').text()).toBe('')
    expect($('.govuk-error-summary').length).toBe(0)
  })

  test('keeps the sanitized dashboard return URL through an invalid action submission', async () => {
    const { cookie } = await signInAs('felixstowe-test')
    const dashboardUrl = '/inspections?tab=completed&page=2'
    const page = await server.inject({
      method: 'GET',
      url: `/inspection/GB-IUU-2026-11002?${new URLSearchParams({ returnUrl: dashboardUrl })}`,
      headers: { cookie }
    })
    const $page = cheerio.load(page.payload)
    expect(
      $page(
        'form[action="/inspection/GB-IUU-2026-11002/action"] input[name="returnUrl"]'
      ).val()
    ).toBe(dashboardUrl)

    const submitted = await server.inject({
      method: 'POST',
      url: '/inspection/GB-IUU-2026-11002/action',
      headers: { cookie },
      payload: {
        crumb: $page('input[name="crumb"]').val(),
        returnUrl: dashboardUrl
      }
    })
    const submittedUrl = new URL(submitted.headers.location, 'http://localhost')
    expect(submittedUrl.pathname).toBe('/inspection/GB-IUU-2026-11002')
    expect(submittedUrl.searchParams.get('errorToken')).toMatch(
      /^[0-9a-f-]{36}$/
    )
    expect(submittedUrl.searchParams.get('returnUrl')).toBe(dashboardUrl)

    const external = await server.inject({
      method: 'POST',
      url: '/inspection/GB-IUU-2026-11002/action',
      headers: { cookie },
      payload: {
        crumb: $page('input[name="crumb"]').val(),
        returnUrl: 'https://evil.example.com/inspections'
      }
    })
    expect(external.headers.location).toMatch(
      /^\/inspection\/GB-IUU-2026-11002\?errorToken=[0-9a-f-]{36}$/
    )
  })

  test('shows the errors and values from the submission it was redirected from', async () => {
    const { cookie } = await signInAs('felixstowe-test')
    const page = await server.inject({
      method: 'GET',
      url: '/inspection/GB-IUU-2026-11002',
      headers: { cookie }
    })
    const crumb = cheerio.load(page.payload)('input[name="crumb"]').val()

    const first = await server.inject({
      method: 'POST',
      url: '/inspection/GB-IUU-2026-11002/action',
      headers: { cookie },
      payload: { crumb }
    })
    const second = await server.inject({
      method: 'POST',
      url: '/inspection/GB-IUU-2026-11002/action',
      headers: { cookie },
      payload: {
        crumb,
        'inspection-action': 'add-note',
        'inspection-action-notes': ''
      }
    })
    const returned = await server.inject({
      method: 'GET',
      url: second.headers.location,
      headers: { cookie }
    })
    const returnedFirst = await server.inject({
      method: 'GET',
      url: first.headers.location,
      headers: { cookie }
    })
    const $ = cheerio.load(returned.payload)

    expect($('.govuk-error-summary').text()).toContain(
      'Enter notes about this action'
    )
    expect($('.govuk-error-summary').text()).not.toContain(
      'Select what you would like to do'
    )
    expect($('input[name="inspection-action"]:checked').val()).toBe('add-note')
    expect(
      cheerio.load(returnedFirst.payload)('.govuk-error-summary').text()
    ).toContain('Select what you would like to do')
  })

  test('keeps the errors and notes of every overlapping submission', async () => {
    const { cookie } = await signInAs('felixstowe-test')
    const page = await server.inject({
      method: 'GET',
      url: '/inspection/GB-IUU-2026-11002',
      headers: { cookie }
    })
    const crumb = cheerio.load(page.payload)('input[name="crumb"]').val()
    const submissions = [
      ['GB-IUU-2026-11002', 'First note'],
      ['GB-IUU-2026-11003', 'Second note'],
      ['GB-IUU-2026-11004', 'Third note']
    ]

    const responses = await Promise.all(
      submissions.map(([reference, notes]) =>
        server.inject({
          method: 'POST',
          url: `/inspection/${reference}/action`,
          headers: { cookie },
          payload: {
            crumb,
            'inspection-action': 'refer-to-enforcement',
            'inspection-action-notes': notes
          }
        })
      )
    )
    const pages = await Promise.all(
      responses.map((response) =>
        server.inject({
          method: 'GET',
          url: response.headers.location,
          headers: { cookie }
        })
      )
    )

    pages.forEach((returned, index) => {
      const $ = cheerio.load(returned.payload)
      expect($('.govuk-error-summary').text()).toContain('Confirm that')
      expect($('textarea[name="inspection-action-notes"]').text()).toBe(
        submissions[index][1]
      )
    })
  })

  test('shows a flash record once when it is read concurrently', async () => {
    const { cookie } = await signInAs('felixstowe-test')
    const page = await server.inject({
      method: 'GET',
      url: '/inspection/GB-IUU-2026-11002',
      headers: { cookie }
    })
    const crumb = cheerio.load(page.payload)('input[name="crumb"]').val()
    const submitted = await server.inject({
      method: 'POST',
      url: '/inspection/GB-IUU-2026-11002/action',
      headers: { cookie },
      payload: { crumb }
    })

    const reads = await Promise.all(
      [1, 2].map(() =>
        server.inject({
          method: 'GET',
          url: submitted.headers.location,
          headers: { cookie }
        })
      )
    )
    const errorSummaries = reads.map(
      ({ payload }) => cheerio.load(payload)('.govuk-error-summary').length
    )

    expect(errorSummaries.sort()).toEqual([0, 1])
  })

  test('does not show a flash record to a different session', async () => {
    const { cookie } = await signInAs('felixstowe-test')
    const { cookie: otherCookie } = await signInAs('felixstowe-test')
    const page = await server.inject({
      method: 'GET',
      url: '/inspection/GB-IUU-2026-11002',
      headers: { cookie }
    })
    const crumb = cheerio.load(page.payload)('input[name="crumb"]').val()
    const submitted = await server.inject({
      method: 'POST',
      url: '/inspection/GB-IUU-2026-11002/action',
      headers: { cookie },
      payload: { crumb }
    })

    const otherSession = await server.inject({
      method: 'GET',
      url: submitted.headers.location,
      headers: { cookie: otherCookie }
    })
    const ownSession = await server.inject({
      method: 'GET',
      url: submitted.headers.location,
      headers: { cookie }
    })

    expect(
      cheerio.load(otherSession.payload)('.govuk-error-summary')
    ).toHaveLength(0)
    expect(
      cheerio.load(ownSession.payload)('.govuk-error-summary')
    ).toHaveLength(1)
  })

  test('does not show errors from an earlier invalid submission after a valid one', async () => {
    const { cookie } = await signInAs('felixstowe-test')
    const page = await server.inject({
      method: 'GET',
      url: '/inspection/GB-IUU-2026-11002',
      headers: { cookie }
    })
    const crumb = cheerio.load(page.payload)('input[name="crumb"]').val()

    const invalid = await server.inject({
      method: 'POST',
      url: '/inspection/GB-IUU-2026-11002/action',
      headers: { cookie },
      payload: { crumb }
    })
    const valid = await server.inject({
      method: 'POST',
      url: '/inspection/GB-IUU-2026-11002/action',
      headers: { cookie },
      payload: {
        crumb,
        'inspection-action': 'add-note',
        'inspection-action-notes': 'Done'
      }
    })
    const returned = await server.inject({
      method: 'GET',
      url: valid.headers.location,
      headers: { cookie }
    })

    expect(invalid.headers.location).toContain('errorToken=')
    expect(cheerio.load(returned.payload)('.govuk-error-summary').length).toBe(
      0
    )
  })

  test('clears the action form after a successful submission', async () => {
    const { cookie } = await signInAs('felixstowe-test')
    const page = await server.inject({
      method: 'GET',
      url: '/inspection/GB-IUU-2026-11002',
      headers: { cookie }
    })
    const crumb = cheerio.load(page.payload)('input[name="crumb"]').val()

    const submitted = await server.inject({
      method: 'POST',
      url: '/inspection/GB-IUU-2026-11002/action',
      headers: { cookie },
      payload: {
        crumb,
        'inspection-action': 'add-note',
        'inspection-action-notes': 'Submitted note'
      }
    })
    const returned = await server.inject({
      method: 'GET',
      url: submitted.headers.location,
      headers: { cookie }
    })
    const $ = cheerio.load(returned.payload)

    expect($('input[name="inspection-action"]:checked')).toHaveLength(0)
    expect($('textarea[name="inspection-action-notes"]').text()).toBe('')
  })

  test('clears the documentary check outcome when another action is re-rendered with errors', async () => {
    const { cookie } = await signInAs('felixstowe-test')
    const page = await server.inject({
      method: 'GET',
      url: '/inspection/GB-IUU-2026-11002',
      headers: { cookie }
    })
    const crumb = cheerio.load(page.payload)('input[name="crumb"]').val()

    const response = await server.inject({
      method: 'POST',
      url: '/inspection/GB-IUU-2026-11002/action',
      headers: { cookie },
      payload: {
        crumb,
        'inspection-action': 'add-note',
        'documentary-check-outcome': 'satisfactory',
        'inspection-action-notes': ''
      }
    })

    expect(response.statusCode).toBe(302)
    const returned = await server.inject({
      method: 'GET',
      url: response.headers.location,
      headers: { cookie }
    })
    const $ = cheerio.load(returned.payload)
    expect($('input[name="documentary-check-outcome"]:checked')).toHaveLength(0)
  })

  test('shows each consignment its own action errors when several are queued', async () => {
    const { cookie } = await signInAs('felixstowe-test')
    const page = await server.inject({
      method: 'GET',
      url: '/inspection/GB-IUU-2026-11002',
      headers: { cookie }
    })
    const crumb = cheerio.load(page.payload)('input[name="crumb"]').val()
    const invalidAction = (reference, sessionCookie) =>
      server.inject({
        method: 'POST',
        url: `/inspection/${reference}/action`,
        headers: { cookie: sessionCookie },
        payload: {
          crumb,
          'inspection-action': 'add-note',
          'inspection-action-notes': ''
        }
      })

    const submittedA = await invalidAction('GB-IUU-2026-11002', cookie)
    const submittedB = await invalidAction('GB-IUU-2026-11003', cookie)

    const returnedB = await server.inject({
      method: 'GET',
      url: submittedB.headers.location,
      headers: { cookie }
    })
    const returnedA = await server.inject({
      method: 'GET',
      url: submittedA.headers.location,
      headers: { cookie }
    })

    expect(
      cheerio.load(returnedB.payload)('.govuk-error-summary').text()
    ).toContain('Enter notes about this action')
    expect(
      cheerio.load(returnedA.payload)('.govuk-error-summary').text()
    ).toContain('Enter notes about this action')
  })

  test('returns not found when submitting an action for an unknown consignment', async () => {
    const { cookie } = await signInAs('felixstowe-test')
    const page = await server.inject({
      method: 'GET',
      url: '/inspection/GB-IUU-2026-11002',
      headers: { cookie }
    })
    const crumb = cheerio.load(page.payload)('input[name="crumb"]').val()

    const response = await server.inject({
      method: 'POST',
      url: '/inspection/GB-IUU-2026-21001/action',
      headers: { cookie },
      payload: { crumb, 'inspection-action': 'add-note' }
    })

    expect(response.statusCode).toBe(404)
  })

  test('requires notes for add-note and redirects to the consignment on a valid action', async () => {
    const { cookie } = await signInAs('felixstowe-test')
    const page = await server.inject({
      method: 'GET',
      url: '/inspection/GB-IUU-2026-11002',
      headers: { cookie }
    })
    const crumb = cheerio.load(page.payload)('input[name="crumb"]').val()

    const invalid = await server.inject({
      method: 'POST',
      url: '/inspection/GB-IUU-2026-11002/action',
      headers: { cookie },
      payload: {
        crumb,
        'inspection-action': 'add-note',
        'inspection-action-notes': '   '
      }
    })
    expect(invalid.statusCode).toBe(302)
    expect(invalid.headers.location).toMatch(
      /^\/inspection\/GB-IUU-2026-11002\?errorToken=[0-9a-f-]{36}$/
    )
    const returned = await server.inject({
      method: 'GET',
      url: invalid.headers.location,
      headers: { cookie }
    })
    expect(
      cheerio.load(returned.payload)('.govuk-error-summary').text()
    ).toContain('Enter notes')

    const valid = await server.inject({
      method: 'POST',
      url: '/inspection/GB-IUU-2026-11002/action',
      headers: { cookie },
      payload: {
        crumb,
        'inspection-action': 'add-note',
        'inspection-action-notes': 'Checked'
      }
    })
    expect(valid.statusCode).toBe(302)
    expect(valid.headers.location).toMatch(
      /^\/inspection\/GB-IUU-2026-11002\?successToken=[0-9a-f-]{36}$/
    )

    const consignment = await server.inject({
      method: 'GET',
      url: valid.headers.location,
      headers: { cookie }
    })
    const $consignment = cheerio.load(consignment.payload)
    expect($consignment('.govuk-notification-banner').text()).toContain(
      'Action captured for GB-IUU-2026-11002'
    )
    expect(
      $consignment('.govuk-notification-banner, h1')
        .first()
        .hasClass('govuk-notification-banner')
    ).toBe(true)

    const nextConsignment = await server.inject({
      method: 'GET',
      url: valid.headers.location,
      headers: { cookie }
    })
    expect(
      cheerio.load(nextConsignment.payload)('.govuk-notification-banner')
    ).toHaveLength(0)
  })

  test('keeps a success banner for each pending redirect and shows it only for its own consignment', async () => {
    const { cookie: signedInCookie } = await signInAs('felixstowe-test')
    const page = await server.inject({
      method: 'GET',
      url: '/inspection/GB-IUU-2026-11002',
      headers: { cookie: signedInCookie }
    })
    const crumb = cheerio.load(page.payload)('input[name="crumb"]').val()
    let cookie = signedInCookie

    const submitNote = async (reference) => {
      const response = await server.inject({
        method: 'POST',
        url: `/inspection/${reference}/action`,
        headers: { cookie },
        payload: {
          crumb,
          'inspection-action': 'add-note',
          'inspection-action-notes': 'Checked'
        }
      })
      cookie = cookiesFor(
        { headers: { 'set-cookie': cookie.split('; ') } },
        response
      )
      return response.headers.location
    }
    const getPage = async (url) => {
      const response = await server.inject({
        method: 'GET',
        url,
        headers: { cookie }
      })
      cookie = cookiesFor(
        { headers: { 'set-cookie': cookie.split('; ') } },
        response
      )
      return cheerio.load(response.payload)('.govuk-notification-banner').text()
    }

    const firstLocation = await submitNote('GB-IUU-2026-11002')
    const secondLocation = await submitNote('GB-IUU-2026-11003')
    expect(firstLocation).not.toBe(secondLocation)

    // A token from one consignment does not show a banner on another.
    const secondToken = new URL(secondLocation, 'http://localhost').search
    expect(
      await getPage(`/inspection/GB-IUU-2026-11002${secondToken}`)
    ).not.toContain('Action captured')

    expect(await getPage(secondLocation)).toContain(
      'Action captured for GB-IUU-2026-11003'
    )
    expect(await getPage(firstLocation)).toContain(
      'Action captured for GB-IUU-2026-11002'
    )
    expect(await getPage(firstLocation)).not.toContain('Action captured')
  })

  test('rejects an inspection action submitted without a crumb', async () => {
    const { cookie } = await signInAs('felixstowe-test')

    const response = await server.inject({
      method: 'POST',
      url: '/inspection/GB-IUU-2026-11002/action',
      headers: { cookie },
      payload: {
        'inspection-action': 'add-note',
        'inspection-action-notes': 'Checked'
      }
    })

    expect(response.statusCode).toBe(403)
  })

  test('shows the document insights warning only for consignments with risk flags', async () => {
    const flagged = cheerio.load(
      (await getDashboardAs('felixstowe-test', '/inspection/GB-IUU-2026-11003'))
        .payload
    )
    const unflagged = cheerio.load(
      (await getDashboardAs('felixstowe-test', '/inspection/GB-IUU-2026-11006'))
        .payload
    )

    expect(flagged('.inspection-overview__warning-text').text()).toContain(
      'Catch certificate SYC/SFA/10/2026-SW0454 (64,000 kg) is not represented in the processing evidence.'
    )
    expect(unflagged('.inspection-overview__warning')).toHaveLength(0)
  })

  test('closes each filter panel before its form', async () => {
    const response = await getDashboardAs('felixstowe-test')

    expect(
      response.payload.match(/<form[^>]*data-inspection-sort-form/g)
    ).toHaveLength(2)
    expect(response.payload).not.toMatch(/<\/form>\s*<\/div>/)
    expect(
      cheerio
        .load(response.payload)(
          'form[data-inspection-sort-form] > .inspection-dashboard__filter-panel'
        )
        .find('button[type="submit"]')
    ).toHaveLength(6)
  })

  test('shows a back link to inspections on the consignment overview', async () => {
    const response = await getDashboardAs(
      'felixstowe-test',
      '/inspection/GB-IUU-2026-11002'
    )
    const $ = cheerio.load(response.payload)

    expect(response.statusCode).toBe(200)
    expect($('a.govuk-back-link').text()).toContain('Back')
    expect($('a.govuk-back-link').attr('href')).toBe('/inspections')
  })

  test('preserves the originating dashboard URL when another tab loads a dashboard', async () => {
    const { cookie } = await signInAs('felixstowe-test')
    const firstDashboardUrl = '/inspections?tab=active&search=GB-IUU-2026-11002'
    const secondDashboardUrl =
      '/inspections?tab=active&search=GB-IUU-2026-11006'
    const firstDashboardResponse = await server.inject({
      method: 'GET',
      url: firstDashboardUrl,
      headers: { cookie }
    })
    const secondDashboardResponse = await server.inject({
      method: 'GET',
      url: secondDashboardUrl,
      headers: { cookie }
    })
    const consignmentUrl = cheerio
      .load(firstDashboardResponse.payload)('.inspection-dashboard__reference')
      .first()
      .attr('href')
    const consignmentResponse = await server.inject({
      method: 'GET',
      url: consignmentUrl,
      headers: { cookie }
    })
    const $ = cheerio.load(consignmentResponse.payload)

    expect(firstDashboardResponse.statusCode).toBe(200)
    expect(secondDashboardResponse.statusCode).toBe(200)
    expect(consignmentResponse.statusCode).toBe(200)
    expect(consignmentUrl).toContain(encodeURIComponent(firstDashboardUrl))
    expect($('a.govuk-back-link').attr('href')).toBe(firstDashboardUrl)
  })

  test.each([
    ['an external URL', 'https://example.com'],
    ['a backslash-prefixed external URL', '/\\example.com/inspections'],
    ['a malformed URL', '/\\['],
    ['a non-dashboard path', '/account']
  ])(
    'uses the dashboard fallback when the consignment return URL is %s',
    async (_description, returnUrl) => {
      const response = await getDashboardAs(
        'felixstowe-test',
        `/inspection/GB-IUU-2026-11002?${new URLSearchParams({ returnUrl })}`
      )
      const $ = cheerio.load(response.payload)

      expect(response.statusCode).toBe(200)
      expect($('a.govuk-back-link').attr('href')).toBe('/inspections')
    }
  )

  test('shows a generated vessel for consignment GB-IUU-2026-11006', async () => {
    const response = await getDashboardAs(
      'felixstowe-test',
      '/inspection/GB-IUU-2026-11006'
    )
    const $ = cheerio.load(response.payload)

    expect(response.statusCode).toBe(200)
    expect($('.inspection-overview__summary-card').eq(3).text()).toMatch(
      /Vessel\s+\S+.*IMO\s+\d{7}/
    )
  })

  test('does not expose a consignment outside the signed-in PHA port', async () => {
    const response = await getDashboardAs(
      'felixstowe-test',
      '/inspection/GB-IUU-2026-21001'
    )

    expect(response.statusCode).toBe(404)
  })

  test('shows the GDS 404 page for the unimplemented completed inspections route', async () => {
    const response = await getDashboardAs(
      'felixstowe-test',
      '/inspections/completed'
    )
    const $ = cheerio.load(response.payload)

    expect(response.statusCode).toBe(404)
    expect($('h1').text()).toContain('404')
    expect(response.payload).toContain('Page not found')
  })

  test('search, filters, and sorting share one form and retain applied state', async () => {
    const response = await getDashboardAs(
      'felixstowe-test',
      '/inspections?tab=active&search=frinsa&filter-status=IN_PROGRESS'
    )
    const $ = cheerio.load(response.payload)
    const form = $('#active form[aria-label="Search and filter consignments"]')

    expect(response.statusCode).toBe(200)
    expect(form.find('input[name="search"]').val()).toBe('frinsa')
    expect(form.find('select[name="filter-status"]').val()).toBe('IN_PROGRESS')
    expect(form.find('select[name="filter-importer"]')).toHaveLength(1)
    expect(form.find('select[name="sort-by"]')).toHaveLength(1)
    expect(form.find('button[type="submit"]').text()).toContain('Apply')
  })

  test('rejects invalid arrival dates and renders a focusable error summary', async () => {
    const response = await getDashboardAs(
      'felixstowe-test',
      '/inspections?search=frinsa&filter-arrival-from=2026-02-31'
    )
    const $ = cheerio.load(response.payload)
    const errorSummary = $('[data-inspection-error-summary]')
    const form = $('#active form[aria-label="Search and filter consignments"]')

    expect(response.statusCode).toBe(200)
    expect(form.find('input[name="search"]').val()).toBe('frinsa')
    expect(form.find('input[name="filter-arrival-from"]').val()).toBe(
      '2026-02-31'
    )
    expect(errorSummary).toHaveLength(1)
    expect(errorSummary.attr('tabindex')).toBe('-1')
    expect(errorSummary.next().hasClass('govuk-caption-l')).toBe(true)
    expect(errorSummary.text()).toContain(
      'Arrival date from must be a real date'
    )
    expect(
      $('input[type="date"][name="filter-arrival-from"]')
        .first()
        .attr('aria-invalid')
    ).toBe('true')
    expect(
      $('input[type="date"][name="filter-arrival-from"]')
        .first()
        .closest('.govuk-form-group')
        .hasClass('govuk-form-group--error')
    ).toBe(true)
  })

  test('summarizes reversed arrival dates above the dashboard and links to the to-date field', async () => {
    const response = await getDashboardAs(
      'felixstowe-test',
      '/inspections?search=GB-IUU-2026-11002&filter-status=REQUIRES_DOCUMENT_CHECK&filter-arrival-from=2026-11-24&filter-arrival-to=2026-11-23'
    )
    const $ = cheerio.load(response.payload)
    const errorSummary = $('[data-inspection-error-summary]')
    const errorLink = errorSummary.find('a')
    const form = $('#active form[aria-label="Search and filter consignments"]')

    expect(response.statusCode).toBe(200)
    expect(form.find('input[name="search"]').val()).toBe('GB-IUU-2026-11002')
    expect(form.find('select[name="filter-status"]').val()).toBe(
      'REQUIRES_DOCUMENT_CHECK'
    )
    expect(form.find('input[name="filter-arrival-from"]').val()).toBe(
      '2026-11-24'
    )
    expect(form.find('input[name="filter-arrival-to"]').val()).toBe(
      '2026-11-23'
    )
    expect(
      $('#active .inspection-dashboard__reference').length
    ).toBeGreaterThan(1)
    expect($('#active [data-search-option]').length).toBeGreaterThan(1)
    expect($('#active .inspection-dashboard__filter-chip')).toHaveLength(0)
    expect(errorLink.attr('href')).toBe('#active-filter-arrival-to')
    expect(errorLink.text()).toBe(
      'Arrival date to must be the same as or after arrival date from'
    )
    expect(
      $('input[type="date"][name="filter-arrival-to"]')
        .first()
        .attr('aria-invalid')
    ).toBe('true')
    expect(
      $('input[type="date"][name="filter-arrival-to"]')
        .first()
        .attr('aria-describedby')
    ).toBe('active-filter-arrival-to-error')
    expect(
      $('input[type="date"][name="filter-arrival-to"]')
        .first()
        .closest('.govuk-form-group')
        .hasClass('govuk-form-group--error')
    ).toBe(true)

    const searchResponse = await getDashboardAs(
      'felixstowe-test',
      '/inspections?tab=active&search=GB-IUU-2026-11002&filter-status=REQUIRES_DOCUMENT_CHECK'
    )
    const searchPage = cheerio.load(searchResponse.payload)
    expect(searchResponse.statusCode).toBe(200)
    expect(searchPage('[data-inspection-error-summary]')).toHaveLength(0)
    expect(searchPage('.inspection-dashboard__reference').text()).toContain(
      'GB-IUU-2026-11002'
    )
    expect(
      searchPage(
        'form[aria-label="Search and filter consignments"] input[name="search"]'
      ).val()
    ).toBe('GB-IUU-2026-11002')
  })

  test('keeps the previously applied filters and results when new filters are invalid', async () => {
    const { cookie: signInCookie } = await signInAs('felixstowe-test')
    const applied = await server.inject({
      url: '/inspections?tab=active&filter-status=REQUIRES_DOCUMENT_CHECK',
      headers: { cookie: signInCookie }
    })
    const appliedPage = cheerio.load(applied.payload)
    const appliedQuery = appliedPage(
      '#active form[aria-label="Search and filter consignments"] [name="applied-query"]'
    ).val()
    const submittedQuery = new URLSearchParams({
      tab: 'active',
      'filter-status': 'IN_PROGRESS',
      'filter-origin': 'France',
      'filter-arrival-from': '2026-11-24',
      'filter-arrival-to': '2026-11-23',
      'applied-query': appliedQuery
    })
    const invalid = await server.inject({
      url: `/inspections?${submittedQuery}`,
      headers: {
        cookie: cookiesFor(
          { headers: { 'set-cookie': signInCookie.split('; ') } },
          applied
        )
      }
    })
    const $ = cheerio.load(invalid.payload)
    const form = $('#active form[aria-label="Search and filter consignments"]')
    const references = (page) =>
      page('#active .inspection-dashboard__reference')
        .map((_index, element) => page(element).text().trim())
        .get()

    expect(invalid.statusCode).toBe(200)
    expect($('[data-inspection-error-summary]')).toHaveLength(1)
    expect(references($)).toEqual(references(appliedPage))
    expect(
      $('#active .inspection-dashboard__filter-chip')
        .map((_index, element) => $(element).text().replace(/\s+/g, ' ').trim())
        .get()
    ).toEqual([expect.stringContaining('Status: Requires document check')])
    expect(form.find('select[name="filter-status"]').val()).toBe('IN_PROGRESS')
    expect(form.find('select[name="filter-origin"]').val()).toBe('France')
  })

  test('shows the active filters heading only when filters are applied', async () => {
    const unfiltered = cheerio.load(
      (await getDashboardAs('felixstowe-test', '/inspections')).payload
    )
    const filtered = cheerio.load(
      (
        await getDashboardAs(
          'felixstowe-test',
          '/inspections?filter-status=IN_PROGRESS'
        )
      ).payload
    )

    expect(
      unfiltered('.inspection-dashboard__active-filters-heading')
    ).toHaveLength(0)
    expect(
      filtered('#active .inspection-dashboard__active-filters-heading')
    ).toHaveLength(1)
  })

  test('shows only submitted notifications and scoped counts for another PHA', async () => {
    const response = await getDashboardAs('dover-test')
    const $ = cheerio.load(response.payload)

    expect(response.statusCode).toBe(200)
    expect(response.payload).toContain(
      'Signed in as Sefa Quillan-Mirabeau, Port of Dover Port Health Authority'
    )
    expect(response.payload).toContain('GB-IUU-2026-21001')
    expect(response.payload).toContain('GB-IUU-2026-21002')
    expect(response.payload).not.toContain('GB-IUU-2026-11002')
    expect(response.payload).not.toContain('GB-IUU-2026-21003')
    expect($('#active .inspection-dashboard__reference')).toHaveLength(10)
    expect(
      $('#active a.inspection-dashboard__reference').first().attr('href')
    ).toMatch(/^\/inspection\/GB-IUU-2026-2\d{4}\?returnUrl=%2Finspections$/)
    expect($('.govuk-tabs__list').text()).toContain('Active (38)')
    expect($('.govuk-tabs__list').text()).toContain('Completed (4)')
    expect(
      $('.inspection-dashboard__summary-value')
        .map((_, value) => $(value).text())
        .get()
    ).toEqual(['17', '11', '0', '0'])
  })
})
