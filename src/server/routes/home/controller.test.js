import { createServer } from '#/server/server.js'
import { AUTH_STRATEGIES } from '#/server/common/constants/auth-strategies.js'
import { ROLES } from '#/server/common/constants/roles.js'
import { beginActionFlashScope } from './action-flash.js'
import Boom from '@hapi/boom'
import {
  getConsignmentDocument,
  getConsignmentDocumentContent
} from '../inspection/services/consignments-api.js'
import * as cheerio from 'cheerio'

vi.mock('../inspection/services/consignments-api.js', async () => {
  const { grimsbyConsignmentSummaries, doverConsignmentSummaries } =
    await import('#/test-helpers/consignments.js')
  const { default: Boom } = await import('@hapi/boom')
  const listConsignments = (organisationId) => {
    if (organisationId === testUsers['grimsby-test'].organisationId) {
      return grimsbyConsignmentSummaries
    }
    if (organisationId === testUsers['dover-test'].organisationId) {
      return doverConsignmentSummaries
    }
    throw Boom.forbidden()
  }
  const getConsignment = (organisationId, reference) => {
    const item = listConsignments(organisationId).find(
      (entry) => entry.reference === reference
    )
    if (!item) {
      throw Boom.notFound()
    }
    return {
      ...item,
      submittedAt: '2026-10-26T15:52:00Z',
      importerEori: 'GB123456789012',
      transportMode: 'VESSEL',
      commodities: [
        {
          commodityCode: '0302',
          description: 'Fresh tuna',
          totalNetWeightKg: 100,
          totalNetFisheryProductWeightKg: 95,
          species: [
            {
              commonName: 'Skipjack tuna',
              scientificName: 'Katsuwonus pelamis',
              speciesCode: 'SKJ',
              netWeightKg: 100,
              netFisheryProductWeightKg: 95
            }
          ]
        }
      ],
      vesselName: 'PENDRUC',
      imoNumber: '9741102',
      containerNumber: 'MSCU2205101',
      documents: {
        CATCH_CERTIFICATE: Array.from(
          { length: item.catchCertificateCount },
          (_, index) => ({
            documentId: `CC-${reference}-${index + 1}`,
            documentReference: `CC ${reference} ${index + 1}`,
            reviewStatus: 'COMPLETE'
          })
        )
      }
    }
  }
  return {
    listConsignments,
    getConsignment,
    getConsignmentDocument: vi.fn((organisationId, reference, documentId) => {
      const consignment = getConsignment(organisationId, reference)
      const document = consignment.documents.CATCH_CERTIFICATE.find(
        ({ documentId: id }) => id === documentId
      )
      if (!document) {
        throw Boom.notFound()
      }
      return {
        reference,
        documentId,
        documentType: 'CATCH_CERTIFICATE',
        documentReference: document.documentReference,
        reviewStatus: document.reviewStatus,
        arrival: {
          portOfEntry: 'Grimsby',
          expectedArrivalDate: '2026-11-30'
        },
        transport: {
          mode: consignment.transportMode,
          vesselName: consignment.vesselName,
          imoNumber: consignment.imoNumber,
          containerNumbers: [consignment.containerNumber],
          transportDocumentReference: 'BL-0318'
        },
        countryOfExport: consignment.originCountry,
        exporter: {
          name: 'Example Exporter',
          address: { townOrCity: 'Akureyri', countryCode: 'Iceland' }
        },
        importer: {
          name: consignment.importer,
          eori: consignment.importerEori,
          email: 'imports@example.org'
        },
        commodities: consignment.commodities
      }
    }),
    getConsignmentDocumentContent: vi.fn(async () => {
      const { Readable } = await import('node:stream')
      const bytes = Buffer.from('%PDF-backend-document')
      return {
        stream: Readable.from([bytes], { objectMode: false }),
        headers: {
          'content-type': 'application/pdf',
          'content-disposition': 'inline; filename="Catch certificate.pdf"',
          'content-length': String(bytes.length),
          'cache-control': 'no-store',
          'x-content-type-options': 'nosniff'
        }
      }
    })
  }
})

vi.hoisted(() => {
  vi.stubEnv('NODE_ENV', 'production')
  vi.stubEnv('ENVIRONMENT', 'test')
  vi.stubEnv('SESSION_CACHE_ENGINE', 'memory')
  vi.stubEnv('LOG_ENABLED', 'false')
})

const TEST_USER_COOKIE = 'test-user'
const TEST_SIGN_IN_PATH = '/test-sign-in'

const testUsers = {
  'grimsby-test': {
    name: 'Aren Valtoris-Okafor',
    organisationId: '7c9e6679-7425-40de-944b-e07fc1f90ae7',
    organisationName: 'Port of Grimsby Port Health Authority'
  },
  'dover-test': {
    name: 'Sefa Quillan-Mirabeau',
    organisationId: 'b3f1a2d4-5e68-4c1b-9a37-2d8e4f6a1c05',
    organisationName: 'Port of Dover Port Health Authority'
  }
}

const credentialsFor = (key) => ({
  ...testUsers[key],
  sessionId: `session-${key}`,
  crn: `crn-${key}`,
  roles: [ROLES.COMPETENT_AUTHORITY],
  scope: [ROLES.COMPETENT_AUTHORITY]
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

  // Requests carrying the test-user cookie are authenticated as that user.
  const installTestAuth = () => {
    const inject = server.inject.bind(server)
    server.inject = (options) => {
      const request = typeof options === 'string' ? { url: options } : options
      const match = new RegExp(`${TEST_USER_COOKIE}=([^;]+)`).exec(
        request.headers?.cookie ?? ''
      )
      if (!match || !testUsers[match[1]]) {
        return inject(request)
      }

      return inject({
        ...request,
        auth: {
          strategy: AUTH_STRATEGIES.SESSION,
          credentials: credentialsFor(match[1])
        }
      })
    }
  }

  const signInAs = async (userKey) => {
    const userCookie = `${TEST_USER_COOKIE}=${userKey}`
    const response = await server.inject({
      method: 'GET',
      url: TEST_SIGN_IN_PATH
    })

    return {
      response,
      cookie: [cookiesFor(response), userCookie].filter(Boolean).join('; ')
    }
  }

  const getDashboardAs = async (userKey, url = '/inspections') => {
    const { cookie } = await signInAs(userKey)
    return server.inject({
      method: 'GET',
      url,
      headers: { cookie }
    })
  }

  const getCertificateLinks = async (reference) => {
    const response = await getDashboardAs(
      'grimsby-test',
      `/inspection/${reference}`
    )
    expect(response.statusCode).toBe(200)
    const $ = cheerio.load(response.payload)
    const links = $('.inspection-case__evidence-table tbody tr')
      .filter(
        (_, row) => $(row).find('th').text().trim() === 'Catch certificates'
      )
      .find('a[href]')
      .map((_, link) => $(link).attr('href'))
      .get()
    expect(links.length).toBeGreaterThan(0)
    return links
  }

  beforeAll(async () => {
    server = await createServer()
    // Starts a yar session and flash scope as the real sign-in callback does
    server.route({
      method: 'GET',
      path: TEST_SIGN_IN_PATH,
      options: { auth: false },
      handler: (request) => {
        beginActionFlashScope(request)
        return 'signed in'
      }
    })
    await server.initialize()
    installTestAuth()
  })

  afterAll(async () => {
    await server.stop({ timeout: 0 })
    vi.unstubAllEnvs()
  })

  test('redirects the root route to the dashboard route', async () => {
    const { cookie } = await signInAs('grimsby-test')
    const response = await server.inject({
      method: 'GET',
      url: '/',
      headers: { cookie }
    })

    expect(response.statusCode).toBe(302)
    expect(response.headers.location).toBe('/inspections')
  })

  test('redirects to sign-in when there is no signed-in user', async () => {
    const response = await server.inject({
      method: 'GET',
      url: '/inspections'
    })

    expect(response.statusCode).toBe(302)
    expect(response.headers.location).toBe(
      '/auth/sign-in?redirect=%2Finspections'
    )
  })

  test('does not register the previous versioned dashboard route', async () => {
    const response = await server.inject({
      method: 'GET',
      url: '/part2/v4/inspections'
    })

    expect(response.statusCode).toBe(404)
  })

  test('denies dashboard access to a user without the competent authority role', async () => {
    const response = await server.inject({
      method: 'GET',
      url: '/inspections',
      auth: {
        strategy: AUTH_STRATEGIES.SESSION,
        credentials: { ...credentialsFor('grimsby-test'), scope: ['Other'] }
      }
    })

    expect(response.statusCode).toBe(403)
  })

  test('shows only submitted notifications for the signed-in PHA port', async () => {
    const response = await getDashboardAs('grimsby-test')
    const $ = cheerio.load(response.payload)

    expect(response.statusCode).toBe(200)
    expect($('.govuk-inset-text [onclick]')).toHaveLength(0)
    expect($('.govuk-inset-text').text()).toContain('Inspection guidance')
    expect(response.payload).toContain(
      'Signed in as Aren Valtoris-Okafor, Port of Grimsby Port Health Authority'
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
      'grimsby-test',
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
      'grimsby-test',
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
      'grimsby-test',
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
    const { cookie } = await signInAs('grimsby-test')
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
      'grimsby-test',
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
      'grimsby-test',
      '/inspections?tab=completed&filter-status=REQUIRES_DOCUMENT_CHECK&filter-origin=France'
    )

    expect(response.statusCode).toBe(302)
    expect(response.headers.location).toBe(
      '/inspections?filter-status=REQUIRES_DOCUMENT_CHECK&filter-origin=France&tab=active#active-results'
    )

    const dashboard = await getDashboardAs(
      'grimsby-test',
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
    const { cookie } = await signInAs('grimsby-test')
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
      'grimsby-test',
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
      'grimsby-test',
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
      'grimsby-test',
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
    const { cookie } = await signInAs('grimsby-test')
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
      'grimsby-test',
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

    const secondPage = await getDashboardAs('grimsby-test', showMoreHref)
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
      'grimsby-test',
      '/inspection/GB-IUU-2026-11002'
    )
    const $ = cheerio.load(response.payload)

    expect(response.statusCode).toBe(200)
    expect($('h1').text()).toContain('Consignment GB-IUU-2026-11002')
    expect(
      $('.inspection-overview__summary-card')
        .first()
        .find('.govuk-heading-m + p')
        .text()
        .trim()
    ).toBe('Not available')
    const cards = $('.inspection-overview__summary-card')
    expect(
      cards
        .find('.inspection-overview__summary-label')
        .map((_, label) => $(label).text().trim())
        .get()
    ).toEqual([
      'Estimated arrival',
      'Importer',
      'Declared weight',
      'Exporting country'
    ])
    expect(cards.eq(1).text()).toContain(
      'New England Seafood International Ltd'
    )
    expect(response.payload).toContain('Skipjack tuna')
    const weights = $('.inspection-overview__comparison-table')
    expect(weights.find('th[scope="rowgroup"]').text()).toBe('0302')
    expect(weights.text()).toContain('Skipjack tuna (Katsuwonus pelamis) SKJ')
    const certificates = $('.inspection-case__evidence-table tbody tr').first()
    expect(certificates.find('th').text()).toBe('Catch certificates')
    expect(certificates.find('.govuk-tag').text()).toBe('Provided')
    expect($('#recent-change-heading').text()).toContain('Recent changes')
    expect($('.inspection-overview__recent-change-timeline')).toHaveLength(1)
    expect($('#documents-insights-heading').text()).toBe('Documents insights')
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

  test('shows the submission date and time when change history is unavailable', async () => {
    const response = await getDashboardAs(
      'grimsby-test',
      '/inspection/GB-IUU-2026-11002'
    )
    const $ = cheerio.load(response.payload)
    const timeline = $('.inspection-overview__recent-change-timeline')
    expect(timeline.find('.moj-timeline__title').text()).toBe(
      'Notification submitted'
    )
    expect(timeline.find('.moj-timeline__byline').text()).toBe('by Importer')
    expect(timeline.find('time').text().trim()).toBe(
      '26 October 2026 at 3:52pm'
    )
  })

  test('opens the notification history placeholder with only its heading and reference', async () => {
    const response = await getDashboardAs(
      'grimsby-test',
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
      'grimsby-test',
      '/inspection/GB-IUU-2026-21001/history'
    )

    expect(response.statusCode).toBe(404)
  })

  test('shows backend certificate details and keeps display references separate from document IDs', async () => {
    getConsignmentDocumentContent.mockClear()
    const overviewResponse = await getDashboardAs(
      'grimsby-test',
      '/inspection/GB-IUU-2026-11002'
    )
    const $overview = cheerio.load(overviewResponse.payload)
    const rows = $overview('.inspection-case__evidence-table tbody tr')
    const certificateLink = rows.first().find('td:last-child a').first()
    expect(rows.last().find('td:last-child').text().trim()).toBe(
      'None supplied'
    )
    const certificateReference = certificateLink.text()
    const documentId = certificateLink.attr('href').split('/').at(-1)

    expect(certificateLink.attr('href')).toBe(
      `/inspection/GB-IUU-2026-11002/evidence/catch-certificate/${documentId}`
    )

    const response = await getDashboardAs(
      'grimsby-test',
      certificateLink.attr('href')
    )
    const $ = cheerio.load(response.payload)

    expect(response.statusCode).toBe(200)
    expect($('h1').text()).toBe(certificateReference)
    expect($('.govuk-caption-l').text()).toBe('Catch certificate')
    expect($('.govuk-summary-list').text()).toContain('Review status')
    expect($('.govuk-summary-list').text()).toContain('Complete')
    expect($('.govuk-summary-list').text()).toContain('GB-IUU-2026-11002')
    expect($('.govuk-summary-list').text()).not.toContain('Certificate status')
    expect($('.govuk-summary-list').text()).not.toContain('Validation status')
    expect($('.govuk-summary-list').text()).not.toContain('Issued by')
    expect(
      $('.govuk-heading-l, .govuk-summary-card__title')
        .map((_, heading) => $(heading).text())
        .get()
    ).toEqual([
      'Species',
      'Document details',
      'Vessel details',
      'Exporter and importer details',
      'Weight data',
      'Arrival'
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
      Arrival: ['Port of entry', 'Expected arrival date'],
      'Document details': ['Document number', 'Product code'],
      'Vessel details': [
        'Transport vessel name',
        'Transport vessel IMO number'
      ],
      'Exporter and importer details': ['Exporter details', 'Importer details']
    }

    for (const [section, expectedFields] of Object.entries(
      expectedFieldsBySection
    )) {
      expect(sectionFields(section)).toEqual(expectedFields)
    }
    expect(
      $('thead .govuk-table__header')
        .map((_, label) => $(label).text().trim())
        .get()
    ).toEqual([
      'Species',
      'Scientific name',
      'Species code',
      'Product code',
      'Net weight',
      'Net fishery product weight'
    ])
    expect($('.govuk-table__body').text()).toContain('Skipjack tuna')
    expect($('.govuk-table__body').text()).toContain('Katsuwonus pelamis')
    expect($('.govuk-table__body').text()).toContain('SKJ')
    expect($('.govuk-table__body').text()).toContain('100 kg')
    expect(getConsignmentDocumentContent).not.toHaveBeenCalled()
    expect($('a.govuk-button').attr('href')).toBe(
      `/inspection/GB-IUU-2026-11002/evidence/catch-certificate/${encodeURIComponent(documentId)}/file`
    )
    expect($('a.govuk-button').attr('target')).toBe('_blank')
    expect($('a.govuk-button').attr('rel')).toBe('noopener noreferrer')

    const pdfResponse = await getDashboardAs(
      'grimsby-test',
      $('a.govuk-button').attr('href')
    )
    expect(pdfResponse.statusCode).toBe(200)
    expect(pdfResponse.headers['content-type']).toBe('application/pdf')
    expect(pdfResponse.headers['content-disposition']).toBe(
      'inline; filename="Catch certificate.pdf"'
    )
    expect(pdfResponse.headers['content-length']).toBe(
      String(Buffer.byteLength('%PDF-backend-document'))
    )
    expect(pdfResponse.headers['cache-control']).toBe('no-store')
    expect(pdfResponse.headers['x-content-type-options']).toBe('nosniff')
    expect(pdfResponse.payload).toBe('%PDF-backend-document')
    expect(getConsignmentDocumentContent).toHaveBeenCalledWith(
      testUsers['grimsby-test'].organisationId,
      'GB-IUU-2026-11002',
      documentId
    )
  })

  test('uses the document name for the title and heading but not the number or URL', async () => {
    const reference = 'GB-IUU-2026-11002'
    const [href] = await getCertificateLinks(reference)
    const documentName = 'FR-CC-2026-BL-018452.pdf'
    getConsignmentDocument.mockResolvedValueOnce({
      reference,
      documentId: decodeURIComponent(href.split('/').at(-1)),
      documentName,
      documentType: 'CATCH_CERTIFICATE'
    })

    const response = await getDashboardAs('grimsby-test', href)
    const $ = cheerio.load(response.payload)
    expect($('title').text()).toContain(documentName)
    expect($('h1').text()).toBe(documentName)
    expect($('.govuk-summary-card dd').first().text()).toBe('Not available')
    expect($(`a[href="${href}/file"]`)).toHaveLength(1)
  })

  test('shows notification net weights by species and sums commodity totals once', async () => {
    const reference = 'GB-IUU-2026-11002'
    const [href] = await getCertificateLinks(reference)
    getConsignmentDocument.mockImplementationOnce(() => ({
      reference,
      documentId: decodeURIComponent(href.split('/').at(-1)),
      documentType: 'CATCH_CERTIFICATE',
      commodities: [
        {
          commodityCode: '03022110',
          totalNetWeightKg: 234.87,
          species: [{ commonName: 'Greenland halibut', netWeightKg: 234.87 }]
        },
        {
          commodityCode: '03022200',
          totalNetWeightKg: 2450,
          species: [{ commonName: 'European plaice', netWeightKg: 2450 }]
        }
      ]
    }))
    const response = await getDashboardAs('grimsby-test', href)
    const $ = cheerio.load(response.payload)
    const details = $('.govuk-summary-card').first()
    expect(details.find('dt').first().text()).toBe('Document number')
    expect(details.find('dd').first().text()).toBe('Not available')
    expect(details.find('dt').last().text()).toBe('Product code')
    expect(details.find('dd').last().text()).toBe('03022110; 03022200')
    const table = $('.govuk-summary-card table')
    expect(
      table
        .find('tbody th, tbody td')
        .map((_, cell) => $(cell).text())
        .get()
    ).toEqual([
      'Net weight (Greenland halibut)',
      '234.87 kg',
      'Net weight (European plaice)',
      '2,450 kg'
    ])
    expect(table.find('tfoot th').text()).toBe('Total net weight')
    expect(table.find('tfoot td').text()).toBe('2,684.87 kg')
  })

  test('combines company and address in each party row and keeps agent contacts separate', async () => {
    const reference = 'GB-IUU-2026-11002'
    const [href] = await getCertificateLinks(reference)
    getConsignmentDocument.mockImplementationOnce(() => ({
      reference,
      documentId: decodeURIComponent(href.split('/').at(-1)),
      documentType: 'CATCH_CERTIFICATE',
      exporter: {
        address: {
          addressLine1: '1 Harbour Road',
          addressLine2: 'Unit 4',
          townOrCity: 'Grimsby',
          county: 'Lincolnshire',
          postcode: 'DN31 1AA',
          countryCode: 'United Kingdom'
        }
      },
      importer: {
        name: 'Example Imports',
        contactName: 'Alex Smith',
        address: {
          addressLine1: '2 Dock Street',
          county: ' ',
          townOrCity: 'Hull'
        },
        phone: '01234 567890'
      },
      agent: {
        name: 'Example Agents',
        contactName: 'Sam Jones',
        address: { postcode: 'HU1 1AA' },
        eori: 'GB123456789012',
        email: 'agent@example.org',
        phone: '01234 567891'
      }
    }))

    const response = await getDashboardAs('grimsby-test', href)
    const $ = cheerio.load(response.payload)
    const cards = $('.govuk-summary-card')
    expect(cards.map((_, card) => $(card).find('h2').text()).get()).toEqual([
      'Document details',
      'Exporter and importer details',
      'Importer agent details'
    ])
    const values = (index) =>
      cards
        .eq(index)
        .find('dd')
        .map((_, field) => $(field).text().trim())
        .get()
    expect(values(1)).toEqual([
      '1 Harbour Road, Unit 4, Grimsby, Lincolnshire, DN31 1AA, United Kingdom',
      'Example Imports, 2 Dock Street, Hull'
    ])
    expect(values(2)).toEqual([
      'Example Agents, HU1 1AA',
      'Sam Jones',
      'GB123456789012',
      'agent@example.org',
      '01234 567891'
    ])
  })

  test('omits certificate sections that are not returned by the backend', async () => {
    const [certificateHref] = await getCertificateLinks('GB-IUU-2026-11004')
    const response = await getDashboardAs('grimsby-test', certificateHref)
    const $ = cheerio.load(response.payload)

    expect(response.statusCode).toBe(200)
    expect($('.govuk-table__container tbody tr')).toHaveLength(1)
    expect($('body').text()).not.toContain('Catch area')
    expect($('body').text()).not.toContain('Fishing gear')
    expect($('body').text()).not.toContain('Validation status')
  })

  test('rejects certificate details returned for a different consignment', async () => {
    const [certificateHref] = await getCertificateLinks('GB-IUU-2026-11002')
    getConsignmentDocument.mockImplementationOnce(() => ({
      reference: 'GB-IUU-2026-99999',
      documentId: 'unexpected-document',
      documentType: 'CATCH_CERTIFICATE'
    }))

    const response = await getDashboardAs('grimsby-test', certificateHref)

    expect(response.statusCode).toBe(502)
  })

  test('returns not found for an evidence reference outside the consignment', async () => {
    const response = await getDashboardAs(
      'grimsby-test',
      '/inspection/GB-IUU-2026-11002/evidence/catch-certificate/CC-ES-21002-01'
    )

    expect(response.statusCode).toBe(404)
  })

  test('provides previous and next links between catch certificates', async () => {
    const certificateLinks = await getCertificateLinks('GB-IUU-2026-11003')
    expect(certificateLinks.length).toBeGreaterThanOrEqual(3)
    const response = await getDashboardAs('grimsby-test', certificateLinks[1])
    const $ = cheerio.load(response.payload)

    expect(response.statusCode).toBe(200)
    expect($('.govuk-pagination__prev a').text()).toContain('Previous')
    expect($('.govuk-pagination__prev a').text()).toContain(
      'CC GB-IUU-2026-11003 1'
    )
    expect($('.govuk-pagination__next a').text()).toContain('Next')
    expect($('.govuk-pagination__next a').text()).toContain(
      'CC GB-IUU-2026-11003 3'
    )
    expect($('.govuk-pagination__prev a').attr('href')).toBe(
      certificateLinks[0]
    )
    expect($('.govuk-pagination__next a').attr('href')).toBe(
      certificateLinks[2]
    )
  })

  test('does not serve a catch certificate PDF outside its consignment scope', async () => {
    getConsignmentDocumentContent.mockClear()
    const invalidPdfUrls = [
      '/inspection/GB-IUU-2026-11002/evidence/catch-certificate/CC-ES-21002-01/file',
      '/inspection/GB-IUU-2026-99999/evidence/catch-certificate/CC-FR-11002-01/file'
    ]

    for (const url of invalidPdfUrls) {
      const response = await getDashboardAs('grimsby-test', url)

      expect(response.statusCode).toBe(404)
    }
    expect(getConsignmentDocumentContent).not.toHaveBeenCalled()
  })

  test('returns the backend not-found response without falling back to a sample PDF', async () => {
    getConsignmentDocumentContent.mockClear()
    const [certificateHref] = await getCertificateLinks('GB-IUU-2026-11002')
    const documentId = certificateHref.split('/').at(-1)
    getConsignmentDocumentContent.mockRejectedValueOnce(Boom.notFound())

    const detailsResponse = await getDashboardAs(
      'grimsby-test',
      certificateHref
    )
    const response = await getDashboardAs(
      'grimsby-test',
      `${certificateHref}/file`
    )

    expect(detailsResponse.statusCode).toBe(200)
    expect(detailsResponse.payload).toContain('Review status')
    expect(detailsResponse.payload).toContain('Complete')
    expect(response.statusCode).toBe(404)
    expect(response.payload).not.toContain('%PDF')
    expect(getConsignmentDocumentContent).toHaveBeenCalledWith(
      testUsers['grimsby-test'].organisationId,
      'GB-IUU-2026-11002',
      documentId
    )
  })

  test('enables the inspection action form with a CSRF token', async () => {
    const response = await getDashboardAs(
      'grimsby-test',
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
    const { cookie } = await signInAs('grimsby-test')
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
    const { cookie } = await signInAs('grimsby-test')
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
    const { cookie } = await signInAs('grimsby-test')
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
    const { cookie } = await signInAs('grimsby-test')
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
    const { cookie } = await signInAs('grimsby-test')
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
    const { cookie } = await signInAs('grimsby-test')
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
    const { cookie } = await signInAs('grimsby-test')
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
    const { cookie } = await signInAs('grimsby-test')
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
    const { cookie } = await signInAs('grimsby-test')
    const { cookie: otherCookie } = await signInAs('grimsby-test')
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
    const { cookie } = await signInAs('grimsby-test')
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
    const { cookie } = await signInAs('grimsby-test')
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
    const { cookie } = await signInAs('grimsby-test')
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
    const { cookie } = await signInAs('grimsby-test')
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
    const { cookie } = await signInAs('grimsby-test')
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
    const { cookie } = await signInAs('grimsby-test')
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
    const { cookie: signedInCookie } = await signInAs('grimsby-test')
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
    const { cookie } = await signInAs('grimsby-test')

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
      (await getDashboardAs('grimsby-test', '/inspection/GB-IUU-2026-11003'))
        .payload
    )
    const unflagged = cheerio.load(
      (await getDashboardAs('grimsby-test', '/inspection/GB-IUU-2026-11006'))
        .payload
    )

    expect(flagged('.inspection-overview__warning-text').text()).toContain(
      'Missing processing evidence'
    )
    expect(unflagged('.inspection-overview__warning')).toHaveLength(0)
  })

  test('closes each filter panel before its form', async () => {
    const response = await getDashboardAs('grimsby-test')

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
      'grimsby-test',
      '/inspection/GB-IUU-2026-11002'
    )
    const $ = cheerio.load(response.payload)

    expect(response.statusCode).toBe(200)
    expect($('a.govuk-back-link').text()).toContain('Back')
    expect($('a.govuk-back-link').attr('href')).toBe('/inspections')
  })

  test('preserves the originating dashboard URL when another tab loads a dashboard', async () => {
    const { cookie } = await signInAs('grimsby-test')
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
        'grimsby-test',
        `/inspection/GB-IUU-2026-11002?${new URLSearchParams({ returnUrl })}`
      )
      const $ = cheerio.load(response.payload)

      expect(response.statusCode).toBe(200)
      expect($('a.govuk-back-link').attr('href')).toBe('/inspections')
    }
  )

  test('does not expose a consignment outside the signed-in PHA port', async () => {
    const response = await getDashboardAs(
      'grimsby-test',
      '/inspection/GB-IUU-2026-21001'
    )

    expect(response.statusCode).toBe(404)
  })

  test('shows the GDS 404 page for the unimplemented completed inspections route', async () => {
    const response = await getDashboardAs(
      'grimsby-test',
      '/inspections/completed'
    )
    const $ = cheerio.load(response.payload)

    expect(response.statusCode).toBe(404)
    expect($('h1').text()).toContain('404')
    expect(response.payload).toContain('Page not found')
  })

  test('search, filters, and sorting share one form and retain applied state', async () => {
    const response = await getDashboardAs(
      'grimsby-test',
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
      'grimsby-test',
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
      'grimsby-test',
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
      'grimsby-test',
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
    const { cookie: signInCookie } = await signInAs('grimsby-test')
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
      (await getDashboardAs('grimsby-test', '/inspections')).payload
    )
    const filtered = cheerio.load(
      (
        await getDashboardAs(
          'grimsby-test',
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
    expect($('#active .inspection-dashboard__reference')).toHaveLength(2)
    expect(
      $('#active a.inspection-dashboard__reference').first().attr('href')
    ).toMatch(/^\/inspection\/GB-IUU-2026-2\d{4}\?returnUrl=%2Finspections$/)
    expect($('.govuk-tabs__list').text()).toContain('Active (2)')
    expect($('.govuk-tabs__list').text()).toContain('Completed (0)')
    expect(
      $('.inspection-dashboard__summary-value')
        .map((_, value) => $(value).text())
        .get()
    ).toEqual(['1', '1', '0', '0'])
  })
})
