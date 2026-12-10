import { createServer } from '#/server/server.js'
import { consignmentController, homeController } from './controller.js'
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
      expect($(reference).attr('href')).toBe(
        `/inspection/${$(reference).text().trim()}`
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
      expect(form.find('[name="sort-by"]')).toHaveLength(1)
      expect(form.find('[name="sort-order"]')).toHaveLength(1)
    }

    const clearedResponse = await getDashboardAs(
      'felixstowe-test',
      '/inspections?tab=completed&clear-filters=true&search=GB-IUU-2026-11002&quick-filter=completed-today'
    )
    const cleared = cheerio.load(clearedResponse.payload)
    const completedForm = cleared(
      '#completed form[aria-label="Search and filter consignments"]'
    )

    expect(clearedResponse.statusCode).toBe(200)
    expect(completedForm.find('[name="tab"]').val()).toBe('completed')
    expect(completedForm.find('[name="search"]').val()).toBe('')
    expect(completedForm.find('[name="quick-filter"]')).toHaveLength(0)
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

  test('the In progress card sets the editable form status without a second filter', async () => {
    const { cookie } = await signInAs('felixstowe-test')
    const loadDashboard = async (url) => {
      const response = await server.inject({ url, headers: { cookie } })
      expect(response.statusCode).toBe(200)
      return cheerio.load(response.payload)
    }
    const before = await loadDashboard(
      '/inspections?search=no-match&filter-origin=France'
    )
    const link = before(
      '.inspection-dashboard__summary-card:contains("In progress") [data-summary-link]'
    ).attr('href')
    const $ = await loadDashboard(link.split('#')[0])
    const form = $('#active form[aria-label="Search and filter consignments"]')

    expect(form.find('[name="filter-status"]').val()).toBe('IN_PROGRESS')
    expect(form.find('[name="search"]').val()).toBe('')
    expect(form.find('[name="filter-origin"]').val()).toBe('__all__')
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

  test('links catch certificate references to a placeholder view', async () => {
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
    expect($('.govuk-summary-list')).toHaveLength(0)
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
    expect(form.find('.govuk-inset-text').text()).toContain(
      'This form is for demonstration purposes only.'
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
    expect(response.headers.location).toBe('/inspection/GB-IUU-2026-11002')
    const returned = await server.inject({
      method: 'GET',
      url: response.headers.location,
      headers: {
        cookie: cookiesFor({ headers: { 'set-cookie': [cookie] } }, response)
      }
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
      url: '/inspection/GB-IUU-2026-11002',
      headers: {
        cookie: cookiesFor({ headers: { 'set-cookie': [cookie] } }, submitted)
      }
    })
    const $ = cheerio.load(returned.payload)

    expect($('input[name="inspection-action"]:checked').val()).toBe(
      'refer-to-enforcement'
    )
    expect($('textarea[name="inspection-action-notes"]').text()).toContain(
      'Kept note'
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
      url: '/inspection/GB-IUU-2026-11002',
      headers: {
        cookie: cookiesFor({ headers: { 'set-cookie': [cookie] } }, submitted)
      }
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
      headers: {
        cookie: cookiesFor({ headers: { 'set-cookie': [cookie] } }, response)
      }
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
    const cookieAfterA = cookiesFor(
      { headers: { 'set-cookie': [cookie] } },
      submittedA
    )
    const submittedB = await invalidAction('GB-IUU-2026-11003', cookieAfterA)
    const cookieAfterB = cookiesFor(
      { headers: { 'set-cookie': [cookieAfterA] } },
      submittedB
    )

    const returnedB = await server.inject({
      method: 'GET',
      url: '/inspection/GB-IUU-2026-11003',
      headers: { cookie: cookieAfterB }
    })
    const cookieAfterGetB = cookiesFor(
      { headers: { 'set-cookie': [cookieAfterB] } },
      returnedB
    )
    const returnedA = await server.inject({
      method: 'GET',
      url: '/inspection/GB-IUU-2026-11002',
      headers: { cookie: cookieAfterGetB }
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

  test('requires notes for add-note and redirects to the dashboard on a valid action', async () => {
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
    expect(invalid.headers.location).toBe('/inspection/GB-IUU-2026-11002')
    const returned = await server.inject({
      method: 'GET',
      url: invalid.headers.location,
      headers: {
        cookie: cookiesFor({ headers: { 'set-cookie': [cookie] } }, invalid)
      }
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
    expect(valid.headers.location).toBe('/inspections')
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
    ).toMatch(/^\/inspection\/GB-IUU-2026-2\d{4}$/)
    expect($('.govuk-tabs__list').text()).toContain('Active (38)')
    expect($('.govuk-tabs__list').text()).toContain('Completed (4)')
    expect(
      $('.inspection-dashboard__summary-value')
        .map((_, value) => $(value).text())
        .get()
    ).toEqual(['17', '11', '0', '0'])
  })
})
